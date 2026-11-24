import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../../../../student-web/package.json', import.meta.url));
const sharp = require('sharp');
const asset = (name) => fileURLToPath(new URL(`../assets/${name}.png`, import.meta.url));

// Remove only the surrounding paper. Paths follow the edges of the approved
// standing and hopping sprites and keep their facial features and mint scarf.
const paths = {
  'rabbit-ready': `M182 86 C176 71 186 60 200 61 C220 63 230 95 235 137
    C252 140 270 157 277 176 C285 195 270 214 249 219
    C253 227 252 241 241 248 L230 248 C225 262 227 274 233 285
    C240 299 231 304 219 302 C213 302 207 299 204 293
    C205 303 197 309 186 307 C175 306 171 300 171 293
    C164 297 158 299 150 298 C150 307 130 307 111 306
    C92 306 90 295 89 285 C87 276 87 265 90 255
    C75 262 62 248 65 232 C69 219 85 215 99 222
    C105 219 115 217 122 215 L88 205 L101 169
    C130 170 144 188 164 193 C166 182 171 169 182 157
    C166 151 144 136 139 111 C136 93 144 77 158 77
    C168 76 176 81 182 86 Z`,
  'rabbit-hop': `M161 91 C150 79 160 62 174 64 C196 65 218 92 229 122
    C252 122 275 137 283 152 C295 170 278 194 255 198
    L246 212 C258 212 272 216 284 224 C297 235 291 243 278 243 L263 240
    C279 253 275 264 264 263 C251 265 234 254 226 250
    C206 256 192 264 169 261 C158 260 151 259 145 257
    C128 271 108 275 96 269 C92 281 81 294 71 292
    C62 291 64 281 69 274 C54 282 53 269 60 258
    C68 246 81 241 91 242 C92 235 94 231 96 226
    C84 233 69 232 68 218 C66 203 78 194 90 197
    C104 195 109 205 116 209 C126 204 135 200 146 198
    L79 180 L90 147 C119 146 140 155 154 165 L170 175
    C172 162 178 153 182 151 C154 149 134 135 123 120
    C112 104 124 90 143 89 C149 88 155 89 161 91 Z`,
};

for (const [name, path] of Object.entries(paths)) {
  const original = sharp(asset(name));
  const { width, height } = await original.metadata();
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><path d="${path}" fill="#fff"/></svg>`);
  await original.ensureAlpha().composite([{ input: mask, blend: 'dest-in' }]).png().toFile(asset(`${name}-cutout`));
}
