"""TAL question grading transport and scoped photo delivery."""
from __future__ import annotations

import base64
import hashlib
import hmac
import http.client
import io
import json
import ssl
import time
import uuid
from urllib.parse import urlencode, urlsplit

from PIL import Image

HOST = "openai.100tal.com"
PATH = "/aisvc/correct/open-correct/api/v1/correct/sse"
MAX_BYTES = 8 * 1024 * 1024


def encoded(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def signature(query, body, secret):
    values = {**query, "request_body": body.decode("utf-8")}
    text = "&".join(f"{key}={values[key]}" for key in sorted(values))
    return base64.b64encode(hmac.new((secret + "&").encode(), text.encode(), hashlib.sha1).digest()).decode()


def https_stream(path, headers, body, timeout):
    """One TLS request, without redirects or retries; bound total read time."""
    deadline = time.monotonic() + timeout
    connection = http.client.HTTPSConnection(HOST, timeout=timeout, context=ssl.create_default_context())
    try:
        connection.request("POST", path, body=body, headers=headers)
        response = connection.getresponse()
        yield response.status, b""
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError()
            if connection.sock:
                connection.sock.settimeout(remaining)
            chunk = response.read1(65536)
            if not chunk:
                break
            yield response.status, chunk
    finally:
        connection.close()


def signed_request(image_urls, pair, account, device, channel):
    body = encoded({'image_url_list': [{'image_url': url} for url in image_urls]})
    query = {'access_key_id': pair[0], 'timestamp': str(int(time.time() * 1000)), 'signature_nonce': str(uuid.uuid4())}
    query['signature'] = signature(query, body, pair[1])
    headers = {'Content-Type': 'application/json', 'Accept': 'text/event-stream', 'Cache-Control': 'no-cache',
               'Connection': 'keep-alive', 'X-TAL-AccountId': account, 'X-TAL-DeviceId': device, 'X-Channel': channel}
    return PATH + '?' + urlencode(query), headers, body


def submission_jpeg(png):
    with Image.open(io.BytesIO(png)) as src:
        image = src.convert('RGB')
    image.thumbnail((3200, 3200), Image.Resampling.LANCZOS)
    for quality in (92, 84, 72, 60):
        out = io.BytesIO()
        image.save(out, 'JPEG', quality=quality, optimize=True)
        if out.tell() <= 3_000_000:
            return out.getvalue()
    image.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
    out = io.BytesIO()
    image.save(out, 'JPEG', quality=72, optimize=True)
    if out.tell() > 3_000_000:
        raise ValueError('image exceeds TAL limit')
    return out.getvalue()


class TalHomeworkProvider:
    provider_name = 'tal'
    model_name = 'correct-sse-v1'
    image_ttl_seconds = 300
    processed_hosts = frozenset({'ss-prod-genie.oss-cn-beijing.aliyuncs.com', 'qz-test.oss-cn-beijing.aliyuncs.com'})

    def __init__(self, key_id, secret, public_base_url, *, transport=https_stream):
        base = urlsplit(public_base_url)
        if (base.scheme != 'https' or not base.hostname or base.username or base.password or base.query or base.fragment
                or not key_id or not secret):
            raise ValueError('TAL credentials and HTTPS image origin required')
        self.pair = (key_id, secret)
        self.public_base_url = public_base_url.rstrip('/')
        self.transport = transport
        self._image_key = hmac.digest(secret.encode(), b'mira/homework/image-delivery/v1', 'sha256')

    def image_signature(self, call_id, expires):
        return hmac.new(self._image_key, f'{call_id}/{expires}'.encode(), hashlib.sha256).hexdigest()

    def stream(self, call_id, expires, child, family):
        url = (f'{self.public_base_url}/api/homework-grading-images/{call_id}.jpg?'
               + urlencode({'expires': expires, 'signature': self.image_signature(call_id, expires)}))
        # Opaque per-business identifiers also serve uploads without a hardware device.
        account = hmac.new(self._image_key, ('account/'+child).encode(), hashlib.sha256).hexdigest()[:32]
        device = hmac.new(self._image_key, ('parent-upload/'+family).encode(), hashlib.sha256).hexdigest()[:32]
        return self.transport(*signed_request([url], self.pair, account, device, 'mira-parent'), 180)

    def corrected_image(self, url):
        """Use only a TAL-owned processed-image host, with no redirects or caller credentials."""
        target = urlsplit(url)
        if (target.scheme != 'https' or target.hostname not in self.processed_hosts or target.port not in (443, None)
                or target.username or target.password or target.fragment):
            return None
        conn = http.client.HTTPSConnection(target.hostname, timeout=8, context=ssl.create_default_context())
        try:
            conn.request('GET', target.path + ('?' + target.query if target.query else ''))
            response = conn.getresponse()
            if response.status != 200:
                return None
            data = response.read(MAX_BYTES + 1)
            if len(data) > MAX_BYTES:
                return None
            with Image.open(io.BytesIO(data)) as im:
                if im.format not in ('JPEG', 'PNG') or im.width * im.height > 24_000_000:
                    return None
                # Preserve the provider's pixel coordinate frame and strip image metadata.
                out = io.BytesIO()
                im.convert('RGB').save(out, 'JPEG', quality=90)
                return out.getvalue(), im.width, im.height
        finally:
            conn.close()
