import { createHash } from 'crypto';

/** Additive operator policy; this is a pronunciation recipe, not a listening verdict.
 * Its canonical digest must match backend/content/textbook_pinyin_pronunciation.v1.json.
 * Keep the original teacher identity and legacy Qwen requests unchanged. */
export const MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY = {
  policyVersion: 'mira.textbook.pinyin-aoe-ssml.v1',
  subject: 'chinese',
  providerId: 'aliyun-cosyvoice',
  modelId: 'cosyvoice-v3-flash',
  voiceId: 'longanwen_v3',
  endpointPath: '/services/audio/tts/SpeechSynthesizer',
  inputParameters: {
    voice: 'longanwen_v3', format: 'wav', sample_rate: 24000,
    enable_ssml: true, rate: 1, pitch: 1, seed: 0, language_hints: ['zh'],
  },
  symbols: {
    'ɑ': { ph: 'a1', carrier: '啊' }, a: { ph: 'a1', carrier: '啊' },
    o: { ph: 'o1', carrier: '哦' }, e: { ph: 'e1', carrier: '鹅' },
    'ā': { ph: 'a1', carrier: '啊' }, 'á': { ph: 'a2', carrier: '啊' },
    'ǎ': { ph: 'a3', carrier: '啊' }, 'à': { ph: 'a4', carrier: '啊' },
    'ō': { ph: 'o1', carrier: '哦' }, 'ó': { ph: 'o2', carrier: '哦' },
    'ǒ': { ph: 'o3', carrier: '哦' }, 'ò': { ph: 'o4', carrier: '哦' },
    'ē': { ph: 'e1', carrier: '鹅' }, 'é': { ph: 'e2', carrier: '鹅' },
    'ě': { ph: 'e3', carrier: '鹅' }, 'è': { ph: 'e4', carrier: '鹅' },
  },
  textHandling: {
    normalization: 'none', xmlEscape: 'amp_lt_gt_quot_apos',
    unsupportedLatin: 'reject', combiningMarks: 'reject', wrapper: 'speak',
  },
  listeningRequired: true,
} as const;

/** Versioned IUU recipe; each formal segment still requires listening review. */
export const MIRA_TEXTBOOK_PINYIN_IUU_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-iuu-ssml.v1",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "voice": "longanwen_v3",
    "format": "wav",
    "sample_rate": 24000,
    "enable_ssml": true,
    "rate": 1,
    "pitch": 1,
    "seed": 0,
    "language_hints": [
      "zh"
    ]
  },
  "symbols": {
    "i": {
      "ph": "yi1",
      "carrier": "衣"
    },
    "ī": {
      "ph": "yi1",
      "carrier": "衣"
    },
    "í": {
      "ph": "yi2",
      "carrier": "衣"
    },
    "ǐ": {
      "ph": "yi3",
      "carrier": "衣"
    },
    "ì": {
      "ph": "yi4",
      "carrier": "衣"
    },
    "u": {
      "ph": "wu1",
      "carrier": "乌"
    },
    "ū": {
      "ph": "wu1",
      "carrier": "乌"
    },
    "ú": {
      "ph": "wu2",
      "carrier": "乌"
    },
    "ǔ": {
      "ph": "wu3",
      "carrier": "乌"
    },
    "ù": {
      "ph": "wu4",
      "carrier": "乌"
    },
    "ü": {
      "ph": "yu1",
      "carrier": "迂"
    },
    "ǖ": {
      "ph": "yu1",
      "carrier": "迂"
    },
    "ǘ": {
      "ph": "yu2",
      "carrier": "迂"
    },
    "ǚ": {
      "ph": "yu3",
      "carrier": "迂"
    },
    "ǜ": {
      "ph": "yu4",
      "carrier": "迂"
    }
  },
  "textHandling": {
    "normalization": "none",
    "xmlEscape": "amp_lt_gt_quot_apos",
    "unsupportedLatin": "reject",
    "combiningMarks": "reject",
    "wrapper": "speak"
  },
  "listeningRequired": true
} as const;

/** Whole-token BPMF candidate recipe. Call-name probes do not approve short consonants. */
export const MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-bpmf-ssml.v1",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "voice": "longanwen_v3",
    "format": "wav",
    "sample_rate": 24000,
    "enable_ssml": true,
    "rate": 1,
    "pitch": 1,
    "seed": 0,
    "language_hints": [
      "zh"
    ]
  },
  "symbols": {
    "b": {
      "ph": "bo1",
      "carrier": "波"
    },
    "p": {
      "ph": "po1",
      "carrier": "坡"
    },
    "m": {
      "ph": "mo1",
      "carrier": "摸"
    },
    "f": {
      "ph": "fo1",
      "carrier": "佛"
    },
    "ɑ": {
      "ph": "a1",
      "carrier": "啊"
    },
    "ba": {
      "ph": "ba1",
      "carrier": "八"
    },
    "bā": {
      "ph": "ba1",
      "carrier": "八"
    },
    "bá": {
      "ph": "ba2",
      "carrier": "拔"
    },
    "bǎ": {
      "ph": "ba3",
      "carrier": "把"
    },
    "bà": {
      "ph": "ba4",
      "carrier": "坝"
    },
    "bō": {
      "ph": "bo1",
      "carrier": "波"
    },
    "bí": {
      "ph": "bi2",
      "carrier": "鼻"
    },
    "bù": {
      "ph": "bu4",
      "carrier": "布"
    },
    "pá": {
      "ph": "pa2",
      "carrier": "爬"
    },
    "pò": {
      "ph": "po4",
      "carrier": "破"
    },
    "pī": {
      "ph": "pi1",
      "carrier": "批"
    },
    "pǔ": {
      "ph": "pu3",
      "carrier": "普"
    },
    "mǎ": {
      "ph": "ma3",
      "carrier": "马"
    },
    "mō": {
      "ph": "mo1",
      "carrier": "摸"
    },
    "mǐ": {
      "ph": "mi3",
      "carrier": "米"
    },
    "mù": {
      "ph": "mu4",
      "carrier": "木"
    },
    "fā": {
      "ph": "fa1",
      "carrier": "发"
    },
    "fó": {
      "ph": "fo2",
      "carrier": "佛"
    },
    "fǔ": {
      "ph": "fu3",
      "carrier": "斧"
    }
  },
  "textHandling": {
    "normalization": "none",
    "xmlEscape": "amp_lt_gt_quot_apos",
    "unsupportedLatin": "reject",
    "combiningMarks": "reject",
    "wrapper": "speak",
    "tokenization": "whole-latin-run-and-longest-chinese-word-v1",
    "latinRunRanges": [
      [
        48,
        57
      ],
      [
        65,
        90
      ],
      [
        97,
        122
      ],
      [
        170,
        170
      ],
      [
        186,
        186
      ],
      [
        192,
        214
      ],
      [
        216,
        246
      ],
      [
        248,
        696
      ],
      [
        736,
        740
      ],
      [
        7424,
        7461
      ],
      [
        7468,
        7516
      ],
      [
        7522,
        7525
      ],
      [
        7531,
        7543
      ],
      [
        7545,
        7614
      ],
      [
        7680,
        7935
      ],
      [
        8305,
        8305
      ],
      [
        8319,
        8319
      ],
      [
        8336,
        8348
      ],
      [
        8490,
        8491
      ],
      [
        8498,
        8498
      ],
      [
        8526,
        8526
      ],
      [
        8544,
        8584
      ],
      [
        11360,
        11391
      ],
      [
        42786,
        42887
      ],
      [
        42891,
        42972
      ],
      [
        42993,
        43007
      ],
      [
        43824,
        43866
      ],
      [
        43868,
        43876
      ],
      [
        43878,
        43881
      ],
      [
        64256,
        64262
      ],
      [
        65313,
        65338
      ],
      [
        65345,
        65370
      ],
      [
        67456,
        67461
      ],
      [
        67463,
        67504
      ],
      [
        67506,
        67514
      ],
      [
        119808,
        120831
      ],
      [
        122624,
        122654
      ],
      [
        122661,
        122666
      ]
    ]
  },
  "listeningRequired": true,
  "words": {
    "爸爸": {
      "ph": "ba4 ba5",
      "carrier": "爸爸"
    },
    "妈妈": {
      "ph": "ma1 ma5",
      "carrier": "妈妈"
    }
  },
  "approvalBoundary": {
    "recipeStatus": "candidate-pending-exact-formal-whole-sentence-listening",
    "approvedProbeScope": "four-base-call-names-only",
    "shortConsonantAccepted": false,
    "formalListeningScope": "every-segment-containing-a-registered-latin-token-or-chinese-word"
  }
} as const;

/** DTNL recipe; six probe approvals do not approve the formal lesson segments. */
export const MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-dtnl-ssml.v1",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "voice": "longanwen_v3",
    "format": "wav",
    "sample_rate": 24000,
    "enable_ssml": true,
    "rate": 1,
    "pitch": 1,
    "seed": 0,
    "language_hints": [
      "zh"
    ]
  },
  "symbols": {
    "d": {
      "ph": "de1",
      "carrier": "的"
    },
    "t": {
      "ph": "te1",
      "carrier": "特"
    },
    "n": {
      "ph": "ne1",
      "carrier": "呢"
    },
    "l": {
      "ph": "le1",
      "carrier": "勒"
    },
    "ǎ": {
      "ph": "a3",
      "carrier": "啊"
    },
    "dǎ": {
      "ph": "da3",
      "carrier": "打"
    },
    "dé": {
      "ph": "de2",
      "carrier": "得"
    },
    "dī": {
      "ph": "di1",
      "carrier": "低"
    },
    "dú": {
      "ph": "du2",
      "carrier": "读"
    },
    "tā": {
      "ph": "ta1",
      "carrier": "他"
    },
    "tè": {
      "ph": "te4",
      "carrier": "特"
    },
    "tǐ": {
      "ph": "ti3",
      "carrier": "体"
    },
    "tú": {
      "ph": "tu2",
      "carrier": "图"
    },
    "ná": {
      "ph": "na2",
      "carrier": "拿"
    },
    "né": {
      "ph": "ne2",
      "carrier": "哪"
    },
    "nǐ": {
      "ph": "ni3",
      "carrier": "你"
    },
    "nù": {
      "ph": "nu4",
      "carrier": "怒"
    },
    "nǚ": {
      "ph": "nv3",
      "carrier": "女"
    },
    "lā": {
      "ph": "la1",
      "carrier": "拉"
    },
    "lè": {
      "ph": "le4",
      "carrier": "乐"
    },
    "lǐ": {
      "ph": "li3",
      "carrier": "里"
    },
    "lù": {
      "ph": "lu4",
      "carrier": "路"
    },
    "lǘ": {
      "ph": "lv2",
      "carrier": "驴"
    }
  },
  "textHandling": {
    "normalization": "none",
    "xmlEscape": "amp_lt_gt_quot_apos",
    "unsupportedLatin": "reject",
    "combiningMarks": "reject",
    "wrapper": "speak",
    "tokenization": "whole-latin-run-and-longest-chinese-word-v1",
    "latinRunRanges": [
      [
        48,
        57
      ],
      [
        65,
        90
      ],
      [
        97,
        122
      ],
      [
        170,
        170
      ],
      [
        186,
        186
      ],
      [
        192,
        214
      ],
      [
        216,
        246
      ],
      [
        248,
        696
      ],
      [
        736,
        740
      ],
      [
        7424,
        7461
      ],
      [
        7468,
        7516
      ],
      [
        7522,
        7525
      ],
      [
        7531,
        7543
      ],
      [
        7545,
        7614
      ],
      [
        7680,
        7935
      ],
      [
        8305,
        8305
      ],
      [
        8319,
        8319
      ],
      [
        8336,
        8348
      ],
      [
        8490,
        8491
      ],
      [
        8498,
        8498
      ],
      [
        8526,
        8526
      ],
      [
        8544,
        8584
      ],
      [
        11360,
        11391
      ],
      [
        42786,
        42887
      ],
      [
        42891,
        42972
      ],
      [
        42993,
        43007
      ],
      [
        43824,
        43866
      ],
      [
        43868,
        43876
      ],
      [
        43878,
        43881
      ],
      [
        64256,
        64262
      ],
      [
        65313,
        65338
      ],
      [
        65345,
        65370
      ],
      [
        67456,
        67461
      ],
      [
        67463,
        67504
      ],
      [
        67506,
        67514
      ],
      [
        119808,
        120831
      ],
      [
        122624,
        122654
      ],
      [
        122661,
        122666
      ]
    ]
  },
  "listeningRequired": true,
  "words": {
    "大地": {
      "ph": "da4 di4",
      "carrier": "大地"
    },
    "马路": {
      "ph": "ma3 lu4",
      "carrier": "马路"
    },
    "泥土": {
      "ph": "ni2 tu3",
      "carrier": "泥土"
    }
  },
  "approvalBoundary": {
    "recipeStatus": "candidate-pending-exact-formal-whole-sentence-listening",
    "approvedProbeScope": "four-base-call-names-and-two-whole-umlaut-syllables-only",
    "shortConsonantAccepted": false,
    "formalListeningScope": "every-segment-containing-a-registered-latin-token-or-chinese-word"
  }
} as const;

/** Garden 2 recipe; registration does not approve probes or formal listening. */
export const MIRA_TEXTBOOK_PINYIN_GARDEN2_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-garden2-ssml.v1",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "voice": "longanwen_v3",
    "format": "wav",
    "sample_rate": 24000,
    "enable_ssml": true,
    "rate": 1,
    "pitch": 1,
    "seed": 0,
    "language_hints": [
      "zh"
    ]
  },
  "symbols": {
    "dǎ": {
      "ph": "da3",
      "carrier": "打"
    },
    "dà": {
      "ph": "da4",
      "carrier": "大"
    },
    "mō": {
      "ph": "mo1",
      "carrier": "摸"
    },
    "mó": {
      "ph": "mo2",
      "carrier": "磨"
    },
    "bí": {
      "ph": "bi2",
      "carrier": "鼻"
    },
    "bǐ": {
      "ph": "bi3",
      "carrier": "笔"
    },
    "pú": {
      "ph": "pu2",
      "carrier": "葡"
    },
    "pù": {
      "ph": "pu4",
      "carrier": "铺"
    },
    "là": {
      "ph": "la4",
      "carrier": "蜡"
    },
    "mǐ": {
      "ph": "mi3",
      "carrier": "米"
    },
    "fú": {
      "ph": "fu2",
      "carrier": "扶"
    },
    "tī": {
      "ph": "ti1",
      "carrier": "梯"
    },
    "dì": {
      "ph": "di4",
      "carrier": "地"
    },
    "tú": {
      "ph": "tu2",
      "carrier": "图"
    },
    "b": {
      "ph": "bo1",
      "carrier": "波"
    },
    "d": {
      "ph": "de1",
      "carrier": "的"
    },
    "f": {
      "ph": "fo1",
      "carrier": "佛"
    },
    "t": {
      "ph": "te1",
      "carrier": "特"
    },
    "ɑ": {
      "ph": "a1",
      "carrier": "啊"
    },
    "i": {
      "ph": "yi1",
      "carrier": "衣"
    },
    "u": {
      "ph": "wu1",
      "carrier": "乌"
    }
  },
  "textHandling": {
    "normalization": "none",
    "xmlEscape": "amp_lt_gt_quot_apos",
    "unsupportedLatin": "reject",
    "combiningMarks": "reject",
    "wrapper": "speak",
    "tokenization": "whole-latin-run-and-longest-chinese-word-v1",
    "latinRunRanges": [
      [
        48,
        57
      ],
      [
        65,
        90
      ],
      [
        97,
        122
      ],
      [
        170,
        170
      ],
      [
        186,
        186
      ],
      [
        192,
        214
      ],
      [
        216,
        246
      ],
      [
        248,
        696
      ],
      [
        736,
        740
      ],
      [
        7424,
        7461
      ],
      [
        7468,
        7516
      ],
      [
        7522,
        7525
      ],
      [
        7531,
        7543
      ],
      [
        7545,
        7614
      ],
      [
        7680,
        7935
      ],
      [
        8305,
        8305
      ],
      [
        8319,
        8319
      ],
      [
        8336,
        8348
      ],
      [
        8490,
        8491
      ],
      [
        8498,
        8498
      ],
      [
        8526,
        8526
      ],
      [
        8544,
        8584
      ],
      [
        11360,
        11391
      ],
      [
        42786,
        42887
      ],
      [
        42891,
        42972
      ],
      [
        42993,
        43007
      ],
      [
        43824,
        43866
      ],
      [
        43868,
        43876
      ],
      [
        43878,
        43881
      ],
      [
        64256,
        64262
      ],
      [
        65313,
        65338
      ],
      [
        65345,
        65370
      ],
      [
        67456,
        67461
      ],
      [
        67463,
        67504
      ],
      [
        67506,
        67514
      ],
      [
        119808,
        120831
      ],
      [
        122624,
        122654
      ],
      [
        122661,
        122666
      ]
    ]
  },
  "listeningRequired": true,
  "words": {},
  "approvalBoundary": {
    "recipeStatus": "candidate-pending-nine-new-whole-syllable-probes-and-exact-formal-sentence-listening",
    "approvedProbeScope": "none-for-u2-l5-pending-human-review",
    "shortConsonantAccepted": false,
    "formalListeningScope": "every-formal-segment-containing-a-registered-latin-token-including-question-feedback-and-repetition",
    "humanReview": "pending",
    "pronunciationApproved": false,
    "formalUseAllowed": false,
    "probeScope": "nine-new-whole-syllables-only; twelve unchanged prior symbol mappings do not need duplicate base probes",
    "probeSuccessDoesNotProve": "formal-context tone accuracy, light-short consonant delivery, complete-sentence fidelity, or publication readiness"
  }
} as const;

/** GKH candidate recipe; registration is not human pronunciation approval. */
export const MIRA_TEXTBOOK_PINYIN_GKH_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-gkh-ssml.v1",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "voice": "longanwen_v3",
    "format": "wav",
    "sample_rate": 24000,
    "enable_ssml": true,
    "rate": 1,
    "pitch": 1,
    "seed": 0,
    "language_hints": [
      "zh"
    ]
  },
  "symbols": {
    "g": {
      "ph": "ge1",
      "carrier": "哥"
    },
    "k": {
      "ph": "ke1",
      "carrier": "科"
    },
    "h": {
      "ph": "he1",
      "carrier": "喝"
    },
    "gā": {
      "ph": "ga1",
      "carrier": "嘎"
    },
    "gè": {
      "ph": "ge4",
      "carrier": "个"
    },
    "gù": {
      "ph": "gu4",
      "carrier": "固"
    },
    "kǎ": {
      "ph": "ka3",
      "carrier": "卡"
    },
    "kē": {
      "ph": "ke1",
      "carrier": "科"
    },
    "kǔ": {
      "ph": "ku3",
      "carrier": "苦"
    },
    "hā": {
      "ph": "ha1",
      "carrier": "哈"
    },
    "hē": {
      "ph": "he1",
      "carrier": "喝"
    },
    "hǔ": {
      "ph": "hu3",
      "carrier": "虎"
    },
    "guā": {
      "ph": "gua1",
      "carrier": "瓜"
    },
    "guà": {
      "ph": "gua4",
      "carrier": "挂"
    },
    "kuā": {
      "ph": "kua1",
      "carrier": "夸"
    },
    "huá": {
      "ph": "hua2",
      "carrier": "滑"
    },
    "guō": {
      "ph": "guo1",
      "carrier": "锅"
    },
    "kuò": {
      "ph": "kuo4",
      "carrier": "阔"
    },
    "huǒ": {
      "ph": "huo3",
      "carrier": "火"
    },
    "u": {
      "ph": "wu1",
      "carrier": "乌"
    },
    "ā": {
      "ph": "a1",
      "carrier": "啊"
    },
    "ò": {
      "ph": "o4",
      "carrier": "哦"
    },
    "ǒ": {
      "ph": "o3",
      "carrier": "哦"
    }
  },
  "textHandling": {
    "normalization": "none",
    "xmlEscape": "amp_lt_gt_quot_apos",
    "unsupportedLatin": "reject",
    "combiningMarks": "reject",
    "wrapper": "speak",
    "tokenization": "whole-latin-run-and-longest-chinese-word-v1",
    "latinRunRanges": [
      [
        48,
        57
      ],
      [
        65,
        90
      ],
      [
        97,
        122
      ],
      [
        170,
        170
      ],
      [
        186,
        186
      ],
      [
        192,
        214
      ],
      [
        216,
        246
      ],
      [
        248,
        696
      ],
      [
        736,
        740
      ],
      [
        7424,
        7461
      ],
      [
        7468,
        7516
      ],
      [
        7522,
        7525
      ],
      [
        7531,
        7543
      ],
      [
        7545,
        7614
      ],
      [
        7680,
        7935
      ],
      [
        8305,
        8305
      ],
      [
        8319,
        8319
      ],
      [
        8336,
        8348
      ],
      [
        8490,
        8491
      ],
      [
        8498,
        8498
      ],
      [
        8526,
        8526
      ],
      [
        8544,
        8584
      ],
      [
        11360,
        11391
      ],
      [
        42786,
        42887
      ],
      [
        42891,
        42972
      ],
      [
        42993,
        43007
      ],
      [
        43824,
        43866
      ],
      [
        43868,
        43876
      ],
      [
        43878,
        43881
      ],
      [
        64256,
        64262
      ],
      [
        65313,
        65338
      ],
      [
        65345,
        65370
      ],
      [
        67456,
        67461
      ],
      [
        67463,
        67504
      ],
      [
        67506,
        67514
      ],
      [
        119808,
        120831
      ],
      [
        122624,
        122654
      ],
      [
        122661,
        122666
      ]
    ]
  },
  "listeningRequired": true,
  "words": {},
  "approvalBoundary": {
    "recipeStatus": "candidate-pending-six-gkh-probes-and-exact-formal-sentence-listening",
    "approvedProbeScope": "none-for-u3-l1-pending-human-review",
    "shortConsonantAccepted": false,
    "formalListeningScope": "every-formal-segment-containing-a-registered-latin-token-including-question-feedback-and-repetition",
    "humanReview": "pending",
    "pronunciationApproved": false,
    "formalUseAllowed": false,
    "probeScope": "three-call-name-plus-explicit-light-short-context-files-and-three-component-to-whole-syllable-files",
    "probeSuccessDoesNotProve": "all sixteen textbook syllables, formal-context tone accuracy, light-short consonant delivery in other sentences, complete-sentence fidelity, or publication readiness",
    "consonantRecipeBoundary": "g/k/h map to ge1/ke1/he1 call-name syllables. The second occurrence in each first probe only adds explicit light-short spoken context and uses the same phoneme recipe; isolated-consonant production or shortening is not encoded or guaranteed.",
    "wholeSyllableBoundary": "The final guā/kuò/huǒ result uses one complete py phoneme each, not concatenated or split letter audio.",
    "naturalChineseWords": "哥哥、弟弟、画画、荷花 remain natural Chinese text; no additional Chinese word mapping or teaching-character targets."
  }
} as const;

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    // Python sort_keys follows code points; every policy key is in the BMP.
    // localeCompare would sort accented symbols differently and corrupt the cross-language identity.
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, v]) => [k, canonical(v)]));
  return value;
}
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
/** JQX frozen recipe; separate probe and formal-sentence listening evidence is required. */
export const MIRA_TEXTBOOK_PINYIN_JQX_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-jqx-ssml.v1",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "voice": "longanwen_v3",
    "format": "wav",
    "sample_rate": 24000,
    "enable_ssml": true,
    "rate": 1,
    "pitch": 1,
    "seed": 0,
    "language_hints": [
      "zh"
    ]
  },
  "symbols": {
    "j": {
      "ph": "ji1",
      "carrier": "鸡"
    },
    "q": {
      "ph": "qi1",
      "carrier": "七"
    },
    "x": {
      "ph": "xi1",
      "carrier": "西"
    },
    "jī": {
      "ph": "ji1",
      "carrier": "鸡"
    },
    "qì": {
      "ph": "qi4",
      "carrier": "气"
    },
    "xī": {
      "ph": "xi1",
      "carrier": "西"
    },
    "jiā": {
      "ph": "jia1",
      "carrier": "家"
    },
    "qiā": {
      "ph": "qia1",
      "carrier": "掐"
    },
    "xiá": {
      "ph": "xia2",
      "carrier": "霞"
    },
    "jū": {
      "ph": "ju1",
      "carrier": "居"
    },
    "qū": {
      "ph": "qu1",
      "carrier": "区"
    },
    "xū": {
      "ph": "xu1",
      "carrier": "虚"
    },
    "i": {
      "ph": "yi1",
      "carrier": "衣"
    },
    "ī": {
      "ph": "yi1",
      "carrier": "衣"
    },
    "ā": {
      "ph": "a1",
      "carrier": "啊"
    },
    "ü": {
      "ph": "yu1",
      "carrier": "迂"
    },
    "ǖ": {
      "ph": "yu1",
      "carrier": "迂"
    },
    "u": {
      "ph": "wu1",
      "carrier": "乌"
    }
  },
  "textHandling": {
    "normalization": "none",
    "xmlEscape": "amp_lt_gt_quot_apos",
    "unsupportedLatin": "reject",
    "combiningMarks": "reject",
    "wrapper": "speak",
    "tokenization": "whole-latin-run-and-longest-chinese-word-v1",
    "latinRunRanges": [
      [
        48,
        57
      ],
      [
        65,
        90
      ],
      [
        97,
        122
      ],
      [
        170,
        170
      ],
      [
        186,
        186
      ],
      [
        192,
        214
      ],
      [
        216,
        246
      ],
      [
        248,
        696
      ],
      [
        736,
        740
      ],
      [
        7424,
        7461
      ],
      [
        7468,
        7516
      ],
      [
        7522,
        7525
      ],
      [
        7531,
        7543
      ],
      [
        7545,
        7614
      ],
      [
        7680,
        7935
      ],
      [
        8305,
        8305
      ],
      [
        8319,
        8319
      ],
      [
        8336,
        8348
      ],
      [
        8490,
        8491
      ],
      [
        8498,
        8498
      ],
      [
        8526,
        8526
      ],
      [
        8544,
        8584
      ],
      [
        11360,
        11391
      ],
      [
        42786,
        42887
      ],
      [
        42891,
        42972
      ],
      [
        42993,
        43007
      ],
      [
        43824,
        43866
      ],
      [
        43868,
        43876
      ],
      [
        43878,
        43881
      ],
      [
        64256,
        64262
      ],
      [
        65313,
        65338
      ],
      [
        65345,
        65370
      ],
      [
        67456,
        67461
      ],
      [
        67463,
        67504
      ],
      [
        67506,
        67514
      ],
      [
        119808,
        120831
      ],
      [
        122624,
        122654
      ],
      [
        122661,
        122666
      ]
    ]
  },
  "listeningRequired": true,
  "words": {},
  "approvalBoundary": {
    "recipeStatus": "candidate-pending-six-jqx-probes-and-exact-formal-sentence-listening",
    "approvedProbeScope": "none-for-u3-l2-pending-human-review",
    "shortConsonantAccepted": false,
    "formalListeningScope": "every-formal-segment-containing-a-registered-latin-token-including-question-feedback-and-repetition",
    "humanReview": "pending",
    "pronunciationApproved": false,
    "formalUseAllowed": false,
    "consonantRecipeBoundary": "j/q/x map to ji1/qi1/xi1 call-name syllables. Explicit light-short context uses the same recipe; isolated consonants and duration are not encoded or guaranteed.",
    "umlautRecipeBoundary": "ju1/qu1/xu1 are proposed complete-syllable spellings, not already vendor-dictionary or human validated; spelling omits the two dots but the vowel sound remains umlaut. No automatic jv/qv/xv fallback.",
    "wholeSyllableBoundary": "Each jī/qì/xī/jiā/qiā/xiá/jū/qū/xū is one complete py phoneme; never letter-by-letter synthesis or concatenated audio.",
    "naturalChineseWords": "打鼓、下棋、搭积木 remain natural Chinese text, requiring later whole-sentence listening for faithful pronunciation and natural connected speech."
  }
} as const;

/** ZCS recipe registration is protocol configuration, not a human/perceptual verdict. */
export const MIRA_TEXTBOOK_PINYIN_ZCS_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-zcs-ssml.v1",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "voice": "longanwen_v3",
    "format": "wav",
    "sample_rate": 24000,
    "enable_ssml": true,
    "rate": 1,
    "pitch": 1,
    "seed": 0,
    "language_hints": [
      "zh"
    ]
  },
  "textHandling": {
    "normalization": "none",
    "xmlEscape": "amp_lt_gt_quot_apos",
    "unsupportedLatin": "reject",
    "combiningMarks": "reject",
    "wrapper": "speak",
    "tokenization": "whole-latin-run-and-longest-chinese-word-v1",
    "latinRunRanges": [
      [
        48,
        57
      ],
      [
        65,
        90
      ],
      [
        97,
        122
      ],
      [
        170,
        170
      ],
      [
        186,
        186
      ],
      [
        192,
        214
      ],
      [
        216,
        246
      ],
      [
        248,
        696
      ],
      [
        736,
        740
      ],
      [
        7424,
        7461
      ],
      [
        7468,
        7516
      ],
      [
        7522,
        7525
      ],
      [
        7531,
        7543
      ],
      [
        7545,
        7614
      ],
      [
        7680,
        7935
      ],
      [
        8305,
        8305
      ],
      [
        8319,
        8319
      ],
      [
        8336,
        8348
      ],
      [
        8490,
        8491
      ],
      [
        8498,
        8498
      ],
      [
        8526,
        8526
      ],
      [
        8544,
        8584
      ],
      [
        11360,
        11391
      ],
      [
        42786,
        42887
      ],
      [
        42891,
        42972
      ],
      [
        42993,
        43007
      ],
      [
        43824,
        43866
      ],
      [
        43868,
        43876
      ],
      [
        43878,
        43881
      ],
      [
        64256,
        64262
      ],
      [
        65313,
        65338
      ],
      [
        65345,
        65370
      ],
      [
        67456,
        67461
      ],
      [
        67463,
        67504
      ],
      [
        67506,
        67514
      ],
      [
        119808,
        120831
      ],
      [
        122624,
        122654
      ],
      [
        122661,
        122666
      ]
    ]
  },
  "listeningRequired": true,
  "symbols": {
    "z": {
      "ph": "zi1",
      "carrier": "资"
    },
    "c": {
      "ph": "ci1",
      "carrier": "疵"
    },
    "s": {
      "ph": "si1",
      "carrier": "丝"
    },
    "zi": {
      "ph": "zi1",
      "carrier": "资"
    },
    "ci": {
      "ph": "ci1",
      "carrier": "疵"
    },
    "si": {
      "ph": "si1",
      "carrier": "丝"
    },
    "zá": {
      "ph": "za2",
      "carrier": "砸"
    },
    "zé": {
      "ph": "ze2",
      "carrier": "责"
    },
    "zǔ": {
      "ph": "zu3",
      "carrier": "祖"
    },
    "zuó": {
      "ph": "zuo2",
      "carrier": "昨"
    },
    "cā": {
      "ph": "ca1",
      "carrier": "擦"
    },
    "cè": {
      "ph": "ce4",
      "carrier": "册"
    },
    "cū": {
      "ph": "cu1",
      "carrier": "粗"
    },
    "cuō": {
      "ph": "cuo1",
      "carrier": "搓"
    },
    "sǎ": {
      "ph": "sa3",
      "carrier": "洒"
    },
    "sè": {
      "ph": "se4",
      "carrier": "色"
    },
    "sù": {
      "ph": "su4",
      "carrier": "素"
    },
    "suǒ": {
      "ph": "suo3",
      "carrier": "锁"
    },
    "zǐ": {
      "ph": "zi3",
      "carrier": "子"
    },
    "cì": {
      "ph": "ci4",
      "carrier": "次"
    },
    "sī": {
      "ph": "si1",
      "carrier": "丝"
    },
    "á": {
      "ph": "a2",
      "carrier": "啊"
    },
    "ā": {
      "ph": "a1",
      "carrier": "啊"
    },
    "ǎ": {
      "ph": "a3",
      "carrier": "啊"
    },
    "ó": {
      "ph": "o2",
      "carrier": "哦"
    },
    "ō": {
      "ph": "o1",
      "carrier": "哦"
    },
    "ǒ": {
      "ph": "o3",
      "carrier": "哦"
    },
    "u": {
      "ph": "wu1",
      "carrier": "乌"
    }
  },
  "words": {
    "句子": {
      "ph": "ju4 zi5",
      "carrier": "句子"
    }
  },
  "approvalBoundary": {
    "recipeStatus": "registered-recipe-pending-six-zcs-probe-protocol-verification-and-separate-formal-operator-review",
    "approvedProbeScope": "none-for-u3-l3-not-dispatched",
    "shortConsonantAccepted": false,
    "formalListeningScope": "every-formal-segment-containing-a-registered-latin-token-or-chinese-word; separate operator inventory also covers natural Chinese target 字/词/句/子 and the full original sentence",
    "humanReview": "not-requested-under-user-authorized-automated-workflow",
    "humanListeningVerified": false,
    "perceptualToneVerified": false,
    "pronunciationApproved": false,
    "formalUseAllowed": false,
    "consonantRecipeBoundary": "z/c/s map to zi1/ci1/si1 call-name syllables. The light-short instruction uses the same recipe. Isolated consonants, absence of a trailing vowel, and shorter duration are not encoded or guaranteed; syntax and ASR cannot establish these perceptual qualities.",
    "wholeSyllableBoundary": "zi/ci/si and each marked textbook syllable are single complete py phonemes. Never split zi/ci/si into a consonant plus the prior yi1 vowel, and never concatenate separately synthesized audio.",
    "neutralToneBoundary": "句子 is matched as one Chinese word with ju4 zi5, using documented tone 5. No global 子-to-zi3 replacement: that would also rewrite natural compounds such as 孩子. Standalone 字/词/句/子 remain original Chinese and must be included in separate formal sentence verification.",
    "scopeBoundary": "The 28 listed Latin tokens and whole word 句子 cover the reviewed 162-speech u3-l3 draft. No unknown Latin token or automatic character fallback is allowed."
  }
} as const;

/** Explicit revision recipe: Chinese text stays natural; all 28 Latin recipes are unchanged.
 * Registration is not a pronunciation verdict and does not replace the v1 default. */
export const MIRA_TEXTBOOK_PINYIN_ZCS_V2_PRONUNCIATION_POLICY = {
  ...MIRA_TEXTBOOK_PINYIN_ZCS_PRONUNCIATION_POLICY,
  policyVersion: 'mira.textbook.pinyin-zcs-ssml.v2',
  words: {},
  approvalBoundary: {
    ...MIRA_TEXTBOOK_PINYIN_ZCS_PRONUNCIATION_POLICY.approvalBoundary,
    neutralToneBoundary: "Chinese words, including 句子, remain original Chinese with no phoneme override. No global 子-to-zi3 replacement. Standalone 字/词/句/子 and full sentences still require separate formal verification; removing an override does not prove pronunciation.",
    scopeBoundary: "The same 28 Latin tokens are unchanged. This version only removes the Chinese whole-word 句子 override for an explicitly bound child revision; the lesson default remains v1. No unknown Latin token or automatic character fallback is allowed.",
  },
} as const;

/** ZHCHSHR recipe registration does not certify perceptual pronunciation or tone. */
export const MIRA_TEXTBOOK_PINYIN_ZHCHSHR_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-zhchshr-ssml.v1",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "voice": "longanwen_v3",
    "format": "wav",
    "sample_rate": 24000,
    "enable_ssml": true,
    "rate": 1,
    "pitch": 1,
    "seed": 0,
    "language_hints": [
      "zh"
    ]
  },
  "textHandling": {
    "normalization": "none",
    "xmlEscape": "amp_lt_gt_quot_apos",
    "unsupportedLatin": "reject",
    "combiningMarks": "reject",
    "wrapper": "speak",
    "tokenization": "whole-latin-run-and-longest-chinese-word-v1",
    "latinRunRanges": [
      [
        48,
        57
      ],
      [
        65,
        90
      ],
      [
        97,
        122
      ],
      [
        170,
        170
      ],
      [
        186,
        186
      ],
      [
        192,
        214
      ],
      [
        216,
        246
      ],
      [
        248,
        696
      ],
      [
        736,
        740
      ],
      [
        7424,
        7461
      ],
      [
        7468,
        7516
      ],
      [
        7522,
        7525
      ],
      [
        7531,
        7543
      ],
      [
        7545,
        7614
      ],
      [
        7680,
        7935
      ],
      [
        8305,
        8305
      ],
      [
        8319,
        8319
      ],
      [
        8336,
        8348
      ],
      [
        8490,
        8491
      ],
      [
        8498,
        8498
      ],
      [
        8526,
        8526
      ],
      [
        8544,
        8584
      ],
      [
        11360,
        11391
      ],
      [
        42786,
        42887
      ],
      [
        42891,
        42972
      ],
      [
        42993,
        43007
      ],
      [
        43824,
        43866
      ],
      [
        43868,
        43876
      ],
      [
        43878,
        43881
      ],
      [
        64256,
        64262
      ],
      [
        65313,
        65338
      ],
      [
        65345,
        65370
      ],
      [
        67456,
        67461
      ],
      [
        67463,
        67504
      ],
      [
        67506,
        67514
      ],
      [
        119808,
        120831
      ],
      [
        122624,
        122654
      ],
      [
        122661,
        122666
      ]
    ]
  },
  "listeningRequired": true,
  "symbols": {
    "zh": {
      "ph": "zhi1",
      "carrier": "知"
    },
    "ch": {
      "ph": "chi1",
      "carrier": "吃"
    },
    "sh": {
      "ph": "shi1",
      "carrier": "诗"
    },
    "r": {
      "ph": "ri1",
      "carrier": "日"
    },
    "zhi": {
      "ph": "zhi1",
      "carrier": "知"
    },
    "chi": {
      "ph": "chi1",
      "carrier": "吃"
    },
    "shi": {
      "ph": "shi1",
      "carrier": "诗"
    },
    "ri": {
      "ph": "ri1",
      "carrier": "日"
    },
    "zhí": {
      "ph": "zhi2",
      "carrier": "直"
    },
    "chī": {
      "ph": "chi1",
      "carrier": "吃"
    },
    "shī": {
      "ph": "shi1",
      "carrier": "诗"
    },
    "rì": {
      "ph": "ri4",
      "carrier": "日"
    },
    "zhā": {
      "ph": "zha1",
      "carrier": "扎"
    },
    "zhè": {
      "ph": "zhe4",
      "carrier": "这"
    },
    "zhù": {
      "ph": "zhu4",
      "carrier": "住"
    },
    "zhuǎ": {
      "ph": "zhua3",
      "carrier": "爪"
    },
    "zhuō": {
      "ph": "zhuo1",
      "carrier": "桌"
    },
    "chá": {
      "ph": "cha2",
      "carrier": "茶"
    },
    "chē": {
      "ph": "che1",
      "carrier": "车"
    },
    "chū": {
      "ph": "chu1",
      "carrier": "出"
    },
    "chuō": {
      "ph": "chuo1",
      "carrier": "戳"
    },
    "shà": {
      "ph": "sha4",
      "carrier": "煞"
    },
    "shé": {
      "ph": "she2",
      "carrier": "蛇"
    },
    "shǔ": {
      "ph": "shu3",
      "carrier": "鼠"
    },
    "shuā": {
      "ph": "shua1",
      "carrier": "刷"
    },
    "shuō": {
      "ph": "shuo1",
      "carrier": "说"
    },
    "rè": {
      "ph": "re4",
      "carrier": "热"
    },
    "rǔ": {
      "ph": "ru3",
      "carrier": "乳"
    },
    "ruò": {
      "ph": "ruo4",
      "carrier": "若"
    },
    "u": {
      "ph": "wu1",
      "carrier": "乌"
    },
    "à": {
      "ph": "a4",
      "carrier": "啊"
    },
    "á": {
      "ph": "a2",
      "carrier": "啊"
    },
    "è": {
      "ph": "e4",
      "carrier": "鹅"
    },
    "é": {
      "ph": "e2",
      "carrier": "鹅"
    },
    "ò": {
      "ph": "o4",
      "carrier": "哦"
    },
    "ù": {
      "ph": "wu4",
      "carrier": "乌"
    },
    "ā": {
      "ph": "a1",
      "carrier": "啊"
    },
    "ē": {
      "ph": "e1",
      "carrier": "鹅"
    },
    "ō": {
      "ph": "o1",
      "carrier": "哦"
    },
    "ū": {
      "ph": "wu1",
      "carrier": "乌"
    },
    "ǎ": {
      "ph": "a3",
      "carrier": "啊"
    },
    "ǔ": {
      "ph": "wu3",
      "carrier": "乌"
    }
  },
  "words": {},
  "approvalBoundary": {
    "recipeStatus": "registered-recipe-pending-eight-probe-protocol-verification-and-separate-formal-operator-review",
    "approvedProbeScope": "none",
    "shortConsonantAccepted": false,
    "formalListeningScope": "All sentences containing these exact 42 Latin tokens; separately inventory natural Chinese target words and the complete original sentences.",
    "humanReview": "not-requested-under-user-authorized-automated-workflow",
    "humanListeningVerified": false,
    "perceptualToneVerified": false,
    "pronunciationApproved": false,
    "formalUseAllowed": false,
    "consonantRecipeBoundary": "zh/ch/sh/r map to zhi1/chi1/shi1/ri1 as call-name syllable candidates. Light-short is a spoken blending-method instruction only, not a promise that the same SSML realizes an isolated consonant or shorter waveform. Use complete synthesized syllables as actual blending demonstrations.",
    "wholeSyllableBoundary": "zhi/chi/shi/ri are complete py syllables; never split the i as yi1, use English r/CMU, or concatenate independently synthesized pieces. r and ri both use ri1 but have different pedagogical labels, not a guaranteed acoustic contrast.",
    "neutralToneBoundary": "words is empty. Preserve natural Chinese including 桌子/擦桌子/折纸/读书/四/十/十四/四十. The textbook neutral zi in 桌子 remains a review target; no global 子 mapping and no unneeded whole-Chinese-word phoneme override.",
    "scopeBoundary": "Exact reviewed 157-speech lesson scope and its 42 listed Latin tokens only. Unknown Latin tokens and combining marks fail closed; no automatic extension or Chinese word override. Registration is a protocol recipe, not perceptual pronunciation, tone or formal-audio approval."
  }
} as const;

/** YW candidate recipe is not perceptual or formal-audio approval. */
export const MIRA_TEXTBOOK_PINYIN_YW_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-yw-ssml.v1",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "voice": "longanwen_v3",
    "format": "wav",
    "sample_rate": 24000,
    "enable_ssml": true,
    "rate": 1,
    "pitch": 1,
    "seed": 0,
    "language_hints": [
      "zh"
    ]
  },
  "textHandling": {
    "normalization": "none",
    "xmlEscape": "amp_lt_gt_quot_apos",
    "unsupportedLatin": "reject",
    "combiningMarks": "reject",
    "wrapper": "speak",
    "tokenization": "whole-latin-run-and-longest-chinese-word-v1",
    "latinRunRanges": [
      [
        48,
        57
      ],
      [
        65,
        90
      ],
      [
        97,
        122
      ],
      [
        170,
        170
      ],
      [
        186,
        186
      ],
      [
        192,
        214
      ],
      [
        216,
        246
      ],
      [
        248,
        696
      ],
      [
        736,
        740
      ],
      [
        7424,
        7461
      ],
      [
        7468,
        7516
      ],
      [
        7522,
        7525
      ],
      [
        7531,
        7543
      ],
      [
        7545,
        7614
      ],
      [
        7680,
        7935
      ],
      [
        8305,
        8305
      ],
      [
        8319,
        8319
      ],
      [
        8336,
        8348
      ],
      [
        8490,
        8491
      ],
      [
        8498,
        8498
      ],
      [
        8526,
        8526
      ],
      [
        8544,
        8584
      ],
      [
        11360,
        11391
      ],
      [
        42786,
        42887
      ],
      [
        42891,
        42972
      ],
      [
        42993,
        43007
      ],
      [
        43824,
        43866
      ],
      [
        43868,
        43876
      ],
      [
        43878,
        43881
      ],
      [
        64256,
        64262
      ],
      [
        65313,
        65338
      ],
      [
        65345,
        65370
      ],
      [
        67456,
        67461
      ],
      [
        67463,
        67504
      ],
      [
        67506,
        67514
      ],
      [
        119808,
        120831
      ],
      [
        122624,
        122654
      ],
      [
        122661,
        122666
      ]
    ]
  },
  "listeningRequired": true,
  "symbols": {
    "y": {
      "ph": "yi1",
      "carrier": "衣"
    },
    "w": {
      "ph": "wu1",
      "carrier": "乌"
    },
    "yi": {
      "ph": "yi1",
      "carrier": "衣"
    },
    "wu": {
      "ph": "wu1",
      "carrier": "乌"
    },
    "yu": {
      "ph": "yu1",
      "carrier": "迂"
    },
    "i": {
      "ph": "yi1",
      "carrier": "衣"
    },
    "u": {
      "ph": "wu1",
      "carrier": "乌"
    },
    "ü": {
      "ph": "yu1",
      "carrier": "迂"
    },
    "yī": {
      "ph": "yi1",
      "carrier": "衣"
    },
    "wǔ": {
      "ph": "wu3",
      "carrier": "五"
    },
    "yǔ": {
      "ph": "yu3",
      "carrier": "雨"
    },
    "á": {
      "ph": "a2",
      "carrier": "啊"
    },
    "yá": {
      "ph": "ya2",
      "carrier": "牙"
    },
    "wá": {
      "ph": "wa2",
      "carrier": "娃"
    },
    "ō": {
      "ph": "o1",
      "carrier": "哦"
    },
    "wō": {
      "ph": "wo1",
      "carrier": "窝"
    }
  },
  "words": {},
  "approvalBoundary": {
    "recipeStatus": "scope-reviewed-registration-candidate-not-applied-pending-five-probe-protocol-verification-and-formal-operator-review",
    "approvedProbeScope": "none",
    "shortConsonantAccepted": false,
    "formalListeningScope": "All exact formal sentences containing these 16 Latin tokens; separately inventory natural Chinese target words and full sentences.",
    "humanReview": "not-requested-under-user-authorized-automated-workflow",
    "humanListeningVerified": false,
    "perceptualToneVerified": false,
    "pronunciationApproved": false,
    "formalUseAllowed": false,
    "consonantRecipeBoundary": "y/w use yi1/wu1 as call-name syllables. Light-short is a blending-method instruction, not proof of isolated consonants or a shorter waveform. Whole syllables are synthesized intact.",
    "wholeSyllableBoundary": "yi/wu/yu and yī/wǔ/yǔ are whole syllables. yu/yǔ use yu1/yu3 with the umlaut vowel, never wu1/wu3 or per-letter concatenation.",
    "neutralToneBoundary": "words is empty. Keep natural Chinese 鱼/鸭子/乌鸦/蚂蚁 and other Chinese unchanged. 鸭子的子 neutral tone and 鱼yú versus yǔ remain separate review concerns; no global 子 or target-word override.",
    "scopeBoundary": "Root reviewed the static textbook scope and original implementation plan: exact 112 speeches and 16 listed Latin tokens. Unknown Latin runs, numeric tone spellings and combining marks fail closed. Registration is intended but not applied; no paid probe, dynamic official stroke observation, perceptual or formal-audio approval is implied."
  }
} as const;

/** Registered Garden 3 recipes do not establish actual audio or perceptual approval. */
export const MIRA_TEXTBOOK_PINYIN_GARDEN3_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-garden3-ssml.v1",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "voice": "longanwen_v3",
    "format": "wav",
    "sample_rate": 24000,
    "enable_ssml": true,
    "rate": 1,
    "pitch": 1,
    "seed": 0,
    "language_hints": [
      "zh"
    ]
  },
  "textHandling": {
    "normalization": "none",
    "xmlEscape": "amp_lt_gt_quot_apos",
    "unsupportedLatin": "reject",
    "combiningMarks": "reject",
    "wrapper": "speak",
    "tokenization": "whole-latin-run-and-longest-chinese-word-v1",
    "latinRunRanges": [
      [
        48,
        57
      ],
      [
        65,
        90
      ],
      [
        97,
        122
      ],
      [
        170,
        170
      ],
      [
        186,
        186
      ],
      [
        192,
        214
      ],
      [
        216,
        246
      ],
      [
        248,
        696
      ],
      [
        736,
        740
      ],
      [
        7424,
        7461
      ],
      [
        7468,
        7516
      ],
      [
        7522,
        7525
      ],
      [
        7531,
        7543
      ],
      [
        7545,
        7614
      ],
      [
        7680,
        7935
      ],
      [
        8305,
        8305
      ],
      [
        8319,
        8319
      ],
      [
        8336,
        8348
      ],
      [
        8490,
        8491
      ],
      [
        8498,
        8498
      ],
      [
        8526,
        8526
      ],
      [
        8544,
        8584
      ],
      [
        11360,
        11391
      ],
      [
        42786,
        42887
      ],
      [
        42891,
        42972
      ],
      [
        42993,
        43007
      ],
      [
        43824,
        43866
      ],
      [
        43868,
        43876
      ],
      [
        43878,
        43881
      ],
      [
        64256,
        64262
      ],
      [
        65313,
        65338
      ],
      [
        65345,
        65370
      ],
      [
        67456,
        67461
      ],
      [
        67463,
        67504
      ],
      [
        67506,
        67514
      ],
      [
        119808,
        120831
      ],
      [
        122624,
        122654
      ],
      [
        122661,
        122666
      ]
    ]
  },
  "listeningRequired": true,
  "symbols": {
    "bo": {
      "ph": "bo5",
      "carrier": "卜"
    },
    "bá": {
      "ph": "ba2",
      "carrier": "拔"
    },
    "bō": {
      "ph": "bo1",
      "carrier": "波"
    },
    "c": {
      "ph": "ci1",
      "carrier": "疵"
    },
    "ch": {
      "ph": "chi1",
      "carrier": "吃"
    },
    "chá": {
      "ph": "cha2",
      "carrier": "茶"
    },
    "chī": {
      "ph": "chi1",
      "carrier": "吃"
    },
    "cā": {
      "ph": "ca1",
      "carrier": "擦"
    },
    "dì": {
      "ph": "di4",
      "carrier": "地"
    },
    "fà": {
      "ph": "fa4",
      "carrier": "发"
    },
    "guā": {
      "ph": "gua1",
      "carrier": "瓜"
    },
    "hē": {
      "ph": "he1",
      "carrier": "喝"
    },
    "jià": {
      "ph": "jia4",
      "carrier": "架"
    },
    "li": {
      "ph": "li5",
      "carrier": "璃"
    },
    "luó": {
      "ph": "luo2",
      "carrier": "萝"
    },
    "lǐ": {
      "ph": "li3",
      "carrier": "里"
    },
    "mǎ": {
      "ph": "ma3",
      "carrier": "马"
    },
    "mǔ": {
      "ph": "mu3",
      "carrier": "母"
    },
    "qí": {
      "ph": "qi2",
      "carrier": "骑"
    },
    "s": {
      "ph": "si1",
      "carrier": "丝"
    },
    "sh": {
      "ph": "shi1",
      "carrier": "诗"
    },
    "shuā": {
      "ph": "shua1",
      "carrier": "刷"
    },
    "shè": {
      "ph": "she4",
      "carrier": "舍"
    },
    "shū": {
      "ph": "shu1",
      "carrier": "书"
    },
    "sù": {
      "ph": "su4",
      "carrier": "素"
    },
    "tuō": {
      "ph": "tuo1",
      "carrier": "拖"
    },
    "x": {
      "ph": "xi1",
      "carrier": "西"
    },
    "xī": {
      "ph": "xi1",
      "carrier": "西"
    },
    "yá": {
      "ph": "ya2",
      "carrier": "牙"
    },
    "z": {
      "ph": "zi1",
      "carrier": "资"
    },
    "zh": {
      "ph": "zhi1",
      "carrier": "知"
    },
    "zhī": {
      "ph": "zhi1",
      "carrier": "知"
    },
    "zhū": {
      "ph": "zhu1",
      "carrier": "蛛"
    },
    "zì": {
      "ph": "zi4",
      "carrier": "字"
    }
  },
  "words": {},
  "approvalBoundary": {
    "recipeStatus": "registered-recipe-pending-seven-probe-protocol-and-formal-audio-verification",
    "approvedProbeScope": "none",
    "shortConsonantAccepted": false,
    "formalListeningScope": "28 Latin-bearing formal sentences and separately inventoried natural-Chinese risks; the complete 150-sentence formal lesson requires later actual audio audit. The two Arabic numeral phrases were explicitly revised to Chinese number words before freezing.",
    "humanReview": "not-requested-under-user-authorized-automated-workflow",
    "humanListeningVerified": false,
    "perceptualToneVerified": false,
    "pronunciationApproved": false,
    "formalUseAllowed": false,
    "consonantRecipeBoundary": "z/zh c/ch s/sh and x preserve prior call-name recipes, not English letter names or verified isolated light-short consonants. zh/ch/sh are whole tokens.",
    "wholeSyllableBoundary": "Unknown runs, numeric tone spellings and combining marks fail closed without normalization. zhī aliases existing zhi1/知 exactly; no wider spelling equivalence.",
    "neutralToneBoundary": "li/bo are li5/bo5 only in this lesson fixed token set for cā bō li and bá luó bo. Phrases are synthesized whole; never splice standalone clips.",
    "naturalChineseBoundary": "words remains empty. 一模一样 must be reviewed for 模 mú in both actual sentences; do not globally override 模/期/数/子 or force 一 tone sandhi.",
    "scopeBoundary": "Derived from draft b40891f9d609a1629ce913213bf73d2075c52ac35fb24f03e60d35bb5f2b4bd5: 150 speeches, 28 Latin-bearing speeches, 34 pinyin tokens, 52 occurrences. 21 existing token entries, one existing-recipe alias, 12 new recipes. Registration does not alter or approve any historical audio or policy."
  }
} as const;

export const MIRA_TEXTBOOK_PINYIN_GARDEN3_V2_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-garden3-ssml.v2",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "voice": "longanwen_v3",
    "format": "wav",
    "sample_rate": 24000,
    "enable_ssml": true,
    "rate": 1,
    "pitch": 1,
    "seed": 0,
    "language_hints": [
      "zh"
    ]
  },
  "textHandling": {
    "normalization": "none",
    "xmlEscape": "amp_lt_gt_quot_apos",
    "unsupportedLatin": "reject",
    "combiningMarks": "reject",
    "wrapper": "speak",
    "tokenization": "whole-latin-run-and-longest-chinese-word-v1",
    "latinRunRanges": [
      [
        48,
        57
      ],
      [
        65,
        90
      ],
      [
        97,
        122
      ],
      [
        170,
        170
      ],
      [
        186,
        186
      ],
      [
        192,
        214
      ],
      [
        216,
        246
      ],
      [
        248,
        696
      ],
      [
        736,
        740
      ],
      [
        7424,
        7461
      ],
      [
        7468,
        7516
      ],
      [
        7522,
        7525
      ],
      [
        7531,
        7543
      ],
      [
        7545,
        7614
      ],
      [
        7680,
        7935
      ],
      [
        8305,
        8305
      ],
      [
        8319,
        8319
      ],
      [
        8336,
        8348
      ],
      [
        8490,
        8491
      ],
      [
        8498,
        8498
      ],
      [
        8526,
        8526
      ],
      [
        8544,
        8584
      ],
      [
        11360,
        11391
      ],
      [
        42786,
        42887
      ],
      [
        42891,
        42972
      ],
      [
        42993,
        43007
      ],
      [
        43824,
        43866
      ],
      [
        43868,
        43876
      ],
      [
        43878,
        43881
      ],
      [
        64256,
        64262
      ],
      [
        65313,
        65338
      ],
      [
        65345,
        65370
      ],
      [
        67456,
        67461
      ],
      [
        67463,
        67504
      ],
      [
        67506,
        67514
      ],
      [
        119808,
        120831
      ],
      [
        122624,
        122654
      ],
      [
        122661,
        122666
      ]
    ]
  },
  "listeningRequired": true,
  "symbols": {
    "bo": {
      "ph": "bo5",
      "carrier": "卜"
    },
    "bá": {
      "ph": "ba2",
      "carrier": "拔"
    },
    "bō": {
      "ph": "bo1",
      "carrier": "波"
    },
    "c": {
      "ph": "ci1",
      "carrier": "疵"
    },
    "ch": {
      "ph": "chi1",
      "carrier": "吃"
    },
    "chá": {
      "ph": "cha2",
      "carrier": "茶"
    },
    "chī": {
      "ph": "chi1",
      "carrier": "吃"
    },
    "cā": {
      "ph": "ca1",
      "carrier": "擦"
    },
    "dì": {
      "ph": "di4",
      "carrier": "地"
    },
    "fà": {
      "ph": "fa4",
      "carrier": "发"
    },
    "guā": {
      "ph": "gua1",
      "carrier": "瓜"
    },
    "hē": {
      "ph": "he1",
      "carrier": "喝"
    },
    "jià": {
      "ph": "jia4",
      "carrier": "架"
    },
    "li": {
      "ph": "li5",
      "carrier": "璃"
    },
    "luó": {
      "ph": "luo2",
      "carrier": "萝"
    },
    "lǐ": {
      "ph": "li3",
      "carrier": "里"
    },
    "mǎ": {
      "ph": "ma3",
      "carrier": "马"
    },
    "mǔ": {
      "ph": "mu3",
      "carrier": "母"
    },
    "qí": {
      "ph": "qi2",
      "carrier": "骑"
    },
    "s": {
      "ph": "si1",
      "carrier": "丝"
    },
    "sh": {
      "ph": "shi1",
      "carrier": "诗"
    },
    "shuā": {
      "ph": "shua1",
      "carrier": "刷"
    },
    "shè": {
      "ph": "she4",
      "carrier": "舍"
    },
    "shū": {
      "ph": "shu1",
      "carrier": "书"
    },
    "sù": {
      "ph": "su4",
      "carrier": "素"
    },
    "tuō": {
      "ph": "tuo1",
      "carrier": "拖"
    },
    "x": {
      "ph": "xi1",
      "carrier": "西"
    },
    "xī": {
      "ph": "xi1",
      "carrier": "西"
    },
    "yá": {
      "ph": "ya2",
      "carrier": "牙"
    },
    "z": {
      "ph": "zi1",
      "carrier": "资"
    },
    "zh": {
      "ph": "zhi1",
      "carrier": "知"
    },
    "zhī": {
      "ph": "zhi1",
      "carrier": "知"
    },
    "zhū": {
      "ph": "zhu1",
      "carrier": "蛛"
    },
    "zì": {
      "ph": "zi4",
      "carrier": "字"
    }
  },
  "words": {},
  "approvalBoundary": {
    "recipeStatus": "registered-exact-alias-recipe-pending-composite-protocol-and-formal-audio-verification",
    "approvedProbeScope": "none",
    "shortConsonantAccepted": false,
    "formalListeningScope": "28 Latin-bearing formal sentences and separately inventoried natural-Chinese risks; the complete 150-sentence formal lesson requires later actual audio audit. The two Arabic numeral phrases were explicitly revised to Chinese number words before freezing.",
    "humanReview": "not-requested-under-user-authorized-automated-workflow",
    "humanListeningVerified": false,
    "perceptualToneVerified": false,
    "pronunciationApproved": false,
    "formalUseAllowed": false,
    "consonantRecipeBoundary": "z/zh c/ch s/sh and x preserve prior call-name recipes, not English letter names or verified isolated light-short consonants. zh/ch/sh are whole tokens.",
    "wholeSyllableBoundary": "Unknown runs, numeric tone spellings and combining marks fail closed without normalization. zhī aliases existing zhi1/知 exactly; no wider spelling equivalence.",
    "neutralToneBoundary": "The exact full source cā bō li。 uses the observed natural-Chinese sub alias 擦玻璃. This is not isolated li5 phoneme or perceptual neutral-tone verification. Other texts retain v1 token recipes, including bo5; no clip splicing.",
    "naturalChineseBoundary": "words remains empty. 一模一样 must be reviewed for 模 mú in both actual sentences; do not globally override 模/期/数/子 or force 一 tone sandhi.",
    "scopeBoundary": "Derived from draft b40891f9d609a1629ce913213bf73d2075c52ac35fb24f03e60d35bb5f2b4bd5: 150 speeches, 28 Latin-bearing speeches, 34 pinyin tokens, 52 occurrences. 21 existing token entries, one existing-recipe alias, 12 new recipes. Registration does not alter or approve any historical audio or policy. Version 2 changes only one exact full-source request; six unchanged v1 probe requests and one pre-registration alias request require explicit original provenance and target-body equality. All approvals remain false."
  },
  "exactTextSsml": {
    "cā bō li。": "<speak><sub alias=\"擦玻璃\">cā bō li</sub>。</speak>"
  }
} as const;

export const MIRA_TEXTBOOK_PINYIN_AIEIUI_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-aieiui-ssml.v1",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "voice": "longanwen_v3",
    "format": "wav",
    "sample_rate": 24000,
    "enable_ssml": true,
    "rate": 1,
    "pitch": 1,
    "seed": 0,
    "language_hints": [
      "zh"
    ]
  },
  "textHandling": {
    "normalization": "none",
    "xmlEscape": "amp_lt_gt_quot_apos",
    "unsupportedLatin": "reject",
    "combiningMarks": "reject",
    "wrapper": "speak",
    "tokenization": "whole-latin-run-and-longest-chinese-word-v1",
    "latinRunRanges": [
      [
        48,
        57
      ],
      [
        65,
        90
      ],
      [
        97,
        122
      ],
      [
        170,
        170
      ],
      [
        186,
        186
      ],
      [
        192,
        214
      ],
      [
        216,
        246
      ],
      [
        248,
        696
      ],
      [
        736,
        740
      ],
      [
        7424,
        7461
      ],
      [
        7468,
        7516
      ],
      [
        7522,
        7525
      ],
      [
        7531,
        7543
      ],
      [
        7545,
        7614
      ],
      [
        7680,
        7935
      ],
      [
        8305,
        8305
      ],
      [
        8319,
        8319
      ],
      [
        8336,
        8348
      ],
      [
        8490,
        8491
      ],
      [
        8498,
        8498
      ],
      [
        8526,
        8526
      ],
      [
        8544,
        8584
      ],
      [
        11360,
        11391
      ],
      [
        42786,
        42887
      ],
      [
        42891,
        42972
      ],
      [
        42993,
        43007
      ],
      [
        43824,
        43866
      ],
      [
        43868,
        43876
      ],
      [
        43878,
        43881
      ],
      [
        64256,
        64262
      ],
      [
        65313,
        65338
      ],
      [
        65345,
        65370
      ],
      [
        67456,
        67461
      ],
      [
        67463,
        67504
      ],
      [
        67506,
        67514
      ],
      [
        119808,
        120831
      ],
      [
        122624,
        122654
      ],
      [
        122661,
        122666
      ]
    ]
  },
  "listeningRequired": true,
  "symbols": {
    "ɑi": {
      "ph": "ai1",
      "carrier": "哀"
    },
    "āi": {
      "ph": "ai1",
      "carrier": "哀"
    },
    "ái": {
      "ph": "ai2",
      "carrier": "挨"
    },
    "ǎi": {
      "ph": "ai3",
      "carrier": "矮"
    },
    "ài": {
      "ph": "ai4",
      "carrier": "爱"
    },
    "ei": {
      "ph": "ei1",
      "carrier": "诶"
    },
    "ēi": {
      "ph": "ei1",
      "carrier": "诶"
    },
    "éi": {
      "ph": "ei2",
      "carrier": "诶"
    },
    "ěi": {
      "ph": "ei3",
      "carrier": "诶"
    },
    "èi": {
      "ph": "ei4",
      "carrier": "诶"
    },
    "ui": {
      "ph": "wei1",
      "carrier": "威"
    },
    "uī": {
      "ph": "wei1",
      "carrier": "威"
    },
    "uí": {
      "ph": "wei2",
      "carrier": "围"
    },
    "uǐ": {
      "ph": "wei3",
      "carrier": "伟"
    },
    "uì": {
      "ph": "wei4",
      "carrier": "味"
    },
    "g": {
      "ph": "ge1",
      "carrier": "哥"
    },
    "u": {
      "ph": "wu1",
      "carrier": "乌"
    },
    "l": {
      "ph": "le1",
      "carrier": "勒"
    },
    "t": {
      "ph": "te1",
      "carrier": "特"
    },
    "gāi": {
      "ph": "gai1",
      "carrier": "该"
    },
    "guāi": {
      "ph": "guai1",
      "carrier": "乖"
    },
    "tái": {
      "ph": "tai2",
      "carrier": "台"
    },
    "kāi": {
      "ph": "kai1",
      "carrier": "开"
    },
    "cāi": {
      "ph": "cai1",
      "carrier": "猜"
    },
    "huài": {
      "ph": "huai4",
      "carrier": "坏"
    },
    "kuài": {
      "ph": "kuai4",
      "carrier": "快"
    },
    "lèi": {
      "ph": "lei4",
      "carrier": "泪"
    },
    "bēi": {
      "ph": "bei1",
      "carrier": "杯"
    },
    "péi": {
      "ph": "pei2",
      "carrier": "陪"
    },
    "fēi": {
      "ph": "fei1",
      "carrier": "飞"
    },
    "gěi": {
      "ph": "gei3",
      "carrier": "给"
    },
    "wéi": {
      "ph": "wei2",
      "carrier": "围"
    },
    "hēi": {
      "ph": "hei1",
      "carrier": "黑"
    },
    "tuǐ": {
      "ph": "tui3",
      "carrier": "腿"
    },
    "huì": {
      "ph": "hui4",
      "carrier": "会"
    },
    "duī": {
      "ph": "dui1",
      "carrier": "堆"
    },
    "chuī": {
      "ph": "chui1",
      "carrier": "吹"
    },
    "zuǐ": {
      "ph": "zui3",
      "carrier": "嘴"
    },
    "suì": {
      "ph": "sui4",
      "carrier": "岁"
    },
    "ruì": {
      "ph": "rui4",
      "carrier": "瑞"
    },
    "pái": {
      "ph": "pai2",
      "carrier": "排"
    },
    "duì": {
      "ph": "dui4",
      "carrier": "队"
    },
    "luó": {
      "ph": "luo2",
      "carrier": "萝"
    },
    "bo": {
      "ph": "bo5",
      "carrier": "卜"
    },
    "bái": {
      "ph": "bai2",
      "carrier": "白"
    },
    "cài": {
      "ph": "cai4",
      "carrier": "菜"
    },
    "yā": {
      "ph": "ya1",
      "carrier": "鸭"
    },
    "lí": {
      "ph": "li2",
      "carrier": "梨"
    },
    "xī": {
      "ph": "xi1",
      "carrier": "西"
    },
    "guā": {
      "ph": "gua1",
      "carrier": "瓜"
    },
    "shū": {
      "ph": "shu1",
      "carrier": "蔬"
    },
    "shuǐ": {
      "ph": "shui3",
      "carrier": "水"
    },
    "guǒ": {
      "ph": "guo3",
      "carrier": "果"
    }
  },
  "words": {},
  "approvalBoundary": {
    "recipeStatus": "registered-candidate-pending-six-fixed-probes-and-exact-formal-sentence-listening",
    "approvedProbeScope": "none-for-u4-l1-pending-human-review",
    "formalListeningScope": "Every formal segment containing a registered Latin token, including all final, tone, spelling, picture-word, question, feedback and repetition segments.",
    "humanReview": "pending",
    "humanListeningVerified": false,
    "perceptualToneVerified": false,
    "pronunciationApproved": false,
    "formalUseAllowed": false,
    "probeScope": "six fixed files: ai base and four tones; ei base and four tones; ui base and four tones; four textbook spelling demonstrations; pai-dui; luo-bo with neutral bo.",
    "wholeTokenBoundary": "Every Latin run is one complete registered token. No Unicode normalization, alpha-a/ASCII-a equivalence, numeric tone spelling, combining tone mark, per-letter fallback or concatenated phoneme recipe is allowed.",
    "uiToneBoundary": "ui uses wei1 only as the unmarked final carrier recipe. Correct marked forms are uī/uí/uǐ/uì and map to wei1..4; ūi/úi/ǔi/ùi are rejected.",
    "neutralToneBoundary": "bo maps only to bo5 in the fixed luó bo probe. Probe approval must explicitly include the neutral tone and does not approve other neutral-tone words.",
    "pictureWordBoundary": "Registered picture/category tokens cover luó bo, bái cài, yā lí, xī guā, shū cài and shuǐ guǒ. Chinese words remain natural Chinese unless the frozen narration uses these exact pinyin tokens.",
    "probeSuccessDoesNotProve": "all 21 textbook whole syllables, unprobed picture-word tokens, complete formal sentence fidelity, or publication readiness; every formal Latin-bearing segment still requires full human listening and ASR cannot establish tone or neutral-tone accuracy."
  }
} as const;

const canonicalJson = (value: unknown) => JSON.stringify(canonical(value));

export const MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY));

export const MIRA_TEXTBOOK_PINYIN_IUU_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_IUU_PRONUNCIATION_POLICY));
export const MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY));
export const MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY));
export const MIRA_TEXTBOOK_PINYIN_GARDEN2_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_GARDEN2_PRONUNCIATION_POLICY));
export const MIRA_TEXTBOOK_PINYIN_GKH_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_GKH_PRONUNCIATION_POLICY));
export const MIRA_TEXTBOOK_PINYIN_JQX_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_JQX_PRONUNCIATION_POLICY));
export const MIRA_TEXTBOOK_PINYIN_ZCS_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_ZCS_PRONUNCIATION_POLICY));
export const MIRA_TEXTBOOK_PINYIN_ZCS_V2_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_ZCS_V2_PRONUNCIATION_POLICY));
export const MIRA_TEXTBOOK_PINYIN_ZHCHSHR_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_ZHCHSHR_PRONUNCIATION_POLICY));
export const MIRA_TEXTBOOK_PINYIN_YW_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_YW_PRONUNCIATION_POLICY));
export const MIRA_TEXTBOOK_PINYIN_GARDEN3_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_GARDEN3_PRONUNCIATION_POLICY));
export const MIRA_TEXTBOOK_PINYIN_GARDEN3_V2_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_GARDEN3_V2_PRONUNCIATION_POLICY));
/** Exact frozen v4 recipe; registration is not a listening verdict. */
export const MIRA_TEXTBOOK_PINYIN_AIEIUI_V4_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-aieiui-ssml.v4",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "voice": "longanwen_v3",
    "format": "wav",
    "sample_rate": 24000,
    "enable_ssml": true,
    "rate": 1,
    "pitch": 1,
    "seed": 0,
    "language_hints": [
      "zh"
    ]
  },
  "textHandling": {
    "normalization": "none",
    "xmlEscape": "amp_lt_gt_quot_apos",
    "unsupportedLatin": "reject",
    "combiningMarks": "reject",
    "wrapper": "speak",
    "tokenization": "whole-latin-run-and-longest-chinese-word-v1",
    "latinRunRanges": [
      [
        48,
        57
      ],
      [
        65,
        90
      ],
      [
        97,
        122
      ],
      [
        170,
        170
      ],
      [
        186,
        186
      ],
      [
        192,
        214
      ],
      [
        216,
        246
      ],
      [
        248,
        696
      ],
      [
        736,
        740
      ],
      [
        7424,
        7461
      ],
      [
        7468,
        7516
      ],
      [
        7522,
        7525
      ],
      [
        7531,
        7543
      ],
      [
        7545,
        7614
      ],
      [
        7680,
        7935
      ],
      [
        8305,
        8305
      ],
      [
        8319,
        8319
      ],
      [
        8336,
        8348
      ],
      [
        8490,
        8491
      ],
      [
        8498,
        8498
      ],
      [
        8526,
        8526
      ],
      [
        8544,
        8584
      ],
      [
        11360,
        11391
      ],
      [
        42786,
        42887
      ],
      [
        42891,
        42972
      ],
      [
        42993,
        43007
      ],
      [
        43824,
        43866
      ],
      [
        43868,
        43876
      ],
      [
        43878,
        43881
      ],
      [
        64256,
        64262
      ],
      [
        65313,
        65338
      ],
      [
        65345,
        65370
      ],
      [
        67456,
        67461
      ],
      [
        67463,
        67504
      ],
      [
        67506,
        67514
      ],
      [
        119808,
        120831
      ],
      [
        122624,
        122654
      ],
      [
        122661,
        122666
      ]
    ]
  },
  "listeningRequired": true,
  "symbols": {
    "ɑi": {
      "ph": "ai1",
      "carrier": "哀"
    },
    "āi": {
      "ph": "ai1",
      "carrier": "哀"
    },
    "ái": {
      "ph": "ai2",
      "carrier": "挨"
    },
    "ǎi": {
      "ph": "ai3",
      "carrier": "矮"
    },
    "ài": {
      "ph": "ai4",
      "carrier": "爱"
    },
    "ei": {
      "ph": "ei1",
      "carrier": "诶"
    },
    "ēi": {
      "ph": "ei1",
      "carrier": "诶"
    },
    "éi": {
      "ph": "ei2",
      "carrier": "诶"
    },
    "ěi": {
      "ph": "ei3",
      "carrier": "诶"
    },
    "èi": {
      "ph": "ei4",
      "carrier": "诶"
    },
    "ui": {
      "ph": "wei1",
      "carrier": "威"
    },
    "uī": {
      "ph": "wei1",
      "carrier": "威"
    },
    "uí": {
      "ph": "wei2",
      "carrier": "围"
    },
    "uǐ": {
      "ph": "wei3",
      "carrier": "伟"
    },
    "uì": {
      "ph": "wei4",
      "carrier": "味"
    },
    "g": {
      "ph": "ge1",
      "carrier": "哥"
    },
    "u": {
      "ph": "wu1",
      "carrier": "乌"
    },
    "l": {
      "ph": "le1",
      "carrier": "勒"
    },
    "t": {
      "ph": "te1",
      "carrier": "特"
    },
    "gāi": {
      "ph": "gai1",
      "carrier": "该"
    },
    "guāi": {
      "ph": "guai1",
      "carrier": "乖"
    },
    "tái": {
      "ph": "tai2",
      "carrier": "台"
    },
    "kāi": {
      "ph": "kai1",
      "carrier": "开"
    },
    "cāi": {
      "ph": "cai1",
      "carrier": "猜"
    },
    "huài": {
      "ph": "huai4",
      "carrier": "坏"
    },
    "kuài": {
      "ph": "kuai4",
      "carrier": "快"
    },
    "lèi": {
      "ph": "lei4",
      "carrier": "泪"
    },
    "bēi": {
      "ph": "bei1",
      "carrier": "杯"
    },
    "péi": {
      "ph": "pei2",
      "carrier": "陪"
    },
    "fēi": {
      "ph": "fei1",
      "carrier": "飞"
    },
    "gěi": {
      "ph": "gei3",
      "carrier": "给"
    },
    "wéi": {
      "ph": "wei2",
      "carrier": "围"
    },
    "hēi": {
      "ph": "hei1",
      "carrier": "黑"
    },
    "tuǐ": {
      "ph": "tui3",
      "carrier": "腿"
    },
    "huì": {
      "ph": "hui4",
      "carrier": "会"
    },
    "duī": {
      "ph": "dui1",
      "carrier": "堆"
    },
    "chuī": {
      "ph": "chui1",
      "carrier": "吹"
    },
    "zuǐ": {
      "ph": "zui3",
      "carrier": "嘴"
    },
    "suì": {
      "ph": "sui4",
      "carrier": "岁"
    },
    "ruì": {
      "ph": "rui4",
      "carrier": "瑞"
    },
    "pái": {
      "ph": "pai2",
      "carrier": "排"
    },
    "duì": {
      "ph": "dui4",
      "carrier": "队"
    },
    "luó": {
      "ph": "luo2",
      "carrier": "萝"
    },
    "bo": {
      "ph": "bo5",
      "carrier": "卜"
    },
    "bái": {
      "ph": "bai2",
      "carrier": "白"
    },
    "cài": {
      "ph": "cai4",
      "carrier": "菜"
    },
    "yā": {
      "ph": "ya1",
      "carrier": "鸭"
    },
    "lí": {
      "ph": "li2",
      "carrier": "梨"
    },
    "xī": {
      "ph": "xi1",
      "carrier": "西"
    },
    "guā": {
      "ph": "gua1",
      "carrier": "瓜"
    },
    "shū": {
      "ph": "shu1",
      "carrier": "蔬"
    },
    "shuǐ": {
      "ph": "shui3",
      "carrier": "水"
    },
    "guǒ": {
      "ph": "guo3",
      "carrier": "果"
    }
  },
  "words": {},
  "approvalBoundary": {
    "recipeStatus": "registered-exact-sub-alias-candidate-pending-six-fixed-probes-and-exact-formal-sentence-listening",
    "approvedProbeScope": "none-for-u4-l1-pending-human-review",
    "formalListeningScope": "Every formal segment containing a registered Latin token, including all final, tone, spelling, picture-word, question, feedback and repetition segments.",
    "humanReview": "pending",
    "humanListeningVerified": false,
    "perceptualToneVerified": false,
    "pronunciationApproved": false,
    "formalUseAllowed": false,
    "probeScope": "six fixed files: ai base and four tones; ei base and four tones; ui base and four tones; four textbook spelling demonstrations; pai-dui; luo-bo with neutral bo.",
    "wholeTokenBoundary": "Every Latin run is one complete registered token. No Unicode normalization, alpha-a/ASCII-a equivalence, numeric tone spelling, combining tone mark, per-letter fallback or concatenated phoneme recipe is allowed.",
    "uiToneBoundary": "ui uses wei1 only as the unmarked final carrier recipe. Correct marked forms are uī/uí/uǐ/uì and map to wei1..4; ūi/úi/ǔi/ùi are rejected.",
    "neutralToneBoundary": "bo maps only to bo5 in the fixed luó bo probe. The exact full source luó bo uses the Garden3 request representation sub alias 萝卜 followed by one Chinese full stop; all other source text keeps the v1 request. This is only a provider request representation and does not establish the second tone or neutral tone. Both must be verified by user listening before formal use.",
    "pictureWordBoundary": "Registered picture/category tokens cover luó bo, bái cài, yā lí, xī guā, shū cài and shuǐ guǒ. Chinese words remain natural Chinese unless the frozen narration uses these exact pinyin tokens.",
    "probeSuccessDoesNotProve": "all 21 textbook whole syllables, unprobed picture-word tokens, complete formal sentence fidelity, or publication readiness; every formal Latin-bearing segment still requires full human listening and ASR cannot establish tone or neutral-tone accuracy.",
    "scopeBoundary": "Version 4 changes only the exact full-source luó bo provider request from the version 3 multi-character phoneme form to the Garden3 sub alias representation. Versions 1 through 3 remain registered for recovery, and no other request, token recipe or approval state changes."
  },
  "exactTextSsml": {
    "luó bo": "<speak><sub alias=\"萝卜\">luó bo</sub>。</speak>"
  }
} as const;

/** Textbook-scoped AO/OU/IU; automatic checks never claim human listening. */
export const MIRA_TEXTBOOK_PINYIN_AOUIU_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-aouiu-ssml.v1",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "voice": "longanwen_v3",
    "format": "wav",
    "sample_rate": 24000,
    "enable_ssml": true,
    "rate": 1,
    "pitch": 1,
    "seed": 0,
    "language_hints": [
      "zh"
    ]
  },
  "textHandling": {
    "normalization": "none",
    "xmlEscape": "amp_lt_gt_quot_apos",
    "unsupportedLatin": "reject",
    "combiningMarks": "reject",
    "wrapper": "speak",
    "tokenization": "whole-latin-run-and-longest-chinese-word-v1",
    "latinRunRanges": [
      [
        48,
        57
      ],
      [
        65,
        90
      ],
      [
        97,
        122
      ],
      [
        170,
        170
      ],
      [
        186,
        186
      ],
      [
        192,
        214
      ],
      [
        216,
        246
      ],
      [
        248,
        696
      ],
      [
        736,
        740
      ],
      [
        7424,
        7461
      ],
      [
        7468,
        7516
      ],
      [
        7522,
        7525
      ],
      [
        7531,
        7543
      ],
      [
        7545,
        7614
      ],
      [
        7680,
        7935
      ],
      [
        8305,
        8305
      ],
      [
        8319,
        8319
      ],
      [
        8336,
        8348
      ],
      [
        8490,
        8491
      ],
      [
        8498,
        8498
      ],
      [
        8526,
        8526
      ],
      [
        8544,
        8584
      ],
      [
        11360,
        11391
      ],
      [
        42786,
        42887
      ],
      [
        42891,
        42972
      ],
      [
        42993,
        43007
      ],
      [
        43824,
        43866
      ],
      [
        43868,
        43876
      ],
      [
        43878,
        43881
      ],
      [
        64256,
        64262
      ],
      [
        65313,
        65338
      ],
      [
        65345,
        65370
      ],
      [
        67456,
        67461
      ],
      [
        67463,
        67504
      ],
      [
        67506,
        67514
      ],
      [
        119808,
        120831
      ],
      [
        122624,
        122654
      ],
      [
        122661,
        122666
      ]
    ]
  },
  "listeningRequired": true,
  "symbols": {
    "ɑo": {
      "ph": "ao1",
      "carrier": "凹"
    },
    "āo": {
      "ph": "ao1",
      "carrier": "凹"
    },
    "áo": {
      "ph": "ao2",
      "carrier": "熬"
    },
    "ǎo": {
      "ph": "ao3",
      "carrier": "袄"
    },
    "ào": {
      "ph": "ao4",
      "carrier": "奥"
    },
    "ou": {
      "ph": "ou1",
      "carrier": "欧"
    },
    "ōu": {
      "ph": "ou1",
      "carrier": "欧"
    },
    "óu": {
      "ph": "ou2",
      "carrier": "呕"
    },
    "ǒu": {
      "ph": "ou3",
      "carrier": "藕"
    },
    "òu": {
      "ph": "ou4",
      "carrier": "怄"
    },
    "iu": {
      "ph": "you1",
      "carrier": "优"
    },
    "iū": {
      "ph": "you1",
      "carrier": "优"
    },
    "iú": {
      "ph": "you2",
      "carrier": "游"
    },
    "iǔ": {
      "ph": "you3",
      "carrier": "有"
    },
    "iù": {
      "ph": "you4",
      "carrier": "又"
    },
    "niǎo": {
      "ph": "niao3",
      "carrier": "鸟"
    },
    "shǎo": {
      "ph": "shao3",
      "carrier": "少"
    },
    "yào": {
      "ph": "yao4",
      "carrier": "要"
    },
    "rào": {
      "ph": "rao4",
      "carrier": "绕"
    },
    "zǎo": {
      "ph": "zao3",
      "carrier": "早"
    },
    "tiào": {
      "ph": "tiao4",
      "carrier": "跳"
    },
    "ròu": {
      "ph": "rou4",
      "carrier": "肉"
    },
    "tóu": {
      "ph": "tou2",
      "carrier": "头"
    },
    "lóu": {
      "ph": "lou2",
      "carrier": "楼"
    },
    "yóu": {
      "ph": "you2",
      "carrier": "游"
    },
    "zǒu": {
      "ph": "zou3",
      "carrier": "走"
    },
    "shōu": {
      "ph": "shou1",
      "carrier": "收"
    },
    "kǒu": {
      "ph": "kou3",
      "carrier": "口"
    },
    "qiú": {
      "ph": "qiu2",
      "carrier": "球"
    },
    "diū": {
      "ph": "diu1",
      "carrier": "丢"
    },
    "liù": {
      "ph": "liu4",
      "carrier": "六"
    },
    "niú": {
      "ph": "niu2",
      "carrier": "牛"
    },
    "xiū": {
      "ph": "xiu1",
      "carrier": "修"
    },
    "jiù": {
      "ph": "jiu4",
      "carrier": "旧"
    },
    "xiǎo": {
      "ph": "xiao3",
      "carrier": "小"
    },
    "qiáo": {
      "ph": "qiao2",
      "carrier": "桥"
    },
    "liú": {
      "ph": "liu2",
      "carrier": "流"
    },
    "shuǐ": {
      "ph": "shui3",
      "carrier": "水"
    },
    "chuí": {
      "ph": "chui2",
      "carrier": "垂"
    },
    "liǔ": {
      "ph": "liu3",
      "carrier": "柳"
    },
    "táo": {
      "ph": "tao2",
      "carrier": "桃"
    },
    "huā": {
      "ph": "hua1",
      "carrier": "花"
    },
    "ɑ": {
      "ph": "a1",
      "carrier": "啊"
    },
    "o": {
      "ph": "o1",
      "carrier": "哦"
    },
    "i": {
      "ph": "yi1",
      "carrier": "衣"
    },
    "u": {
      "ph": "wu1",
      "carrier": "乌"
    },
    "n": {
      "ph": "ne1",
      "carrier": "呢"
    },
    "sh": {
      "ph": "shi1",
      "carrier": "诗"
    },
    "y": {
      "ph": "yi1",
      "carrier": "衣"
    },
    "r": {
      "ph": "ri1",
      "carrier": "日"
    },
    "z": {
      "ph": "zi1",
      "carrier": "资"
    },
    "t": {
      "ph": "te1",
      "carrier": "特"
    },
    "l": {
      "ph": "le1",
      "carrier": "勒"
    },
    "q": {
      "ph": "qi1",
      "carrier": "七"
    },
    "d": {
      "ph": "de1",
      "carrier": "的"
    },
    "x": {
      "ph": "xi1",
      "carrier": "西"
    },
    "j": {
      "ph": "ji1",
      "carrier": "鸡"
    },
    "k": {
      "ph": "ke1",
      "carrier": "科"
    }
  },
  "words": {},
  "approvalBoundary": {
    "recipeStatus": "registered-textbook-scoped-ssml-recipe-for-existing-operator-verification",
    "sourceScope": "pep-chinese-g1-upper-2022-standard / 20260924-directory-3 / u4-l2; verified printed pages 47 and 48; 19 whole syllables, xiǎo niú writing, four pictured word pairs.",
    "providerReuse": "The previously user-confirmed Aliyun CosyVoice-v3-flash longanwen_v3 SSML provider, input parameters, whole-token validation and unchanged-WAV/PCM verification are reused. New lesson files are not claimed to have been individually heard.",
    "formalListeningScope": "No new per-sentence human confirmation requirement. Existing user-authorized automatic initialization, complete-sentence ASR, exact receipt identity and real-browser review remain required; automatic checks do not establish perceptual pronunciation or tone accuracy.",
    "humanReview": "not-performed-for-this-lesson",
    "humanListeningVerified": false,
    "perceptualToneVerified": false,
    "pronunciationApproved": false,
    "formalUseAllowed": false,
    "probeScope": "Three exact fixed requests: ɑo and its four tones; ou and its four tones; iu and its four tones. Probe bytes are evidence only and never imported as formal narration.",
    "wholeTokenBoundary": "Every Latin run is one complete registered token. No Unicode normalization, alpha-a/ASCII-a equivalence, numeric tone spelling, combining tone mark, per-letter fallback or concatenated phoneme recipe is allowed.",
    "iuToneBoundary": "Unmarked iu uses you1 as its carrier recipe; the marked forms iū/iú/iǔ/iù use you1..4. īu/íu/ǐu/ìu and numeric tone spellings are rejected. These SSML recipes are not a claim that new audio has passed listening.",
    "formalScopeBoundary": "Ordinary Chinese narration remains natural Chinese. Every formal Latin token must be in this exact lesson policy. No aieiui exact-text override or unresolved-ASR publication exception is inherited.",
    "publicationBoundary": "No probe or policy registration alone authorizes publication. Preserve original ASR results and use the existing strict operator review; unresolved differences are not silently accepted."
  }
} as const;

/** Exact front-nasal lesson recipe; not a provider, listening or publication approval. */
export const MIRA_TEXTBOOK_PINYIN_ANENINUNUN_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-aneninunun-ssml.v1",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "voice": "longanwen_v3",
    "format": "wav",
    "sample_rate": 24000,
    "enable_ssml": true,
    "rate": 1,
    "pitch": 1,
    "seed": 0,
    "language_hints": [
      "zh"
    ]
  },
  "textHandling": {
    "normalization": "none",
    "xmlEscape": "amp_lt_gt_quot_apos",
    "unsupportedLatin": "reject",
    "combiningMarks": "reject",
    "wrapper": "speak",
    "tokenization": "whole-latin-run-and-longest-chinese-word-v1",
    "latinRunRanges": [
      [
        48,
        57
      ],
      [
        65,
        90
      ],
      [
        97,
        122
      ],
      [
        170,
        170
      ],
      [
        186,
        186
      ],
      [
        192,
        214
      ],
      [
        216,
        246
      ],
      [
        248,
        696
      ],
      [
        736,
        740
      ],
      [
        7424,
        7461
      ],
      [
        7468,
        7516
      ],
      [
        7522,
        7525
      ],
      [
        7531,
        7543
      ],
      [
        7545,
        7614
      ],
      [
        7680,
        7935
      ],
      [
        8305,
        8305
      ],
      [
        8319,
        8319
      ],
      [
        8336,
        8348
      ],
      [
        8490,
        8491
      ],
      [
        8498,
        8498
      ],
      [
        8526,
        8526
      ],
      [
        8544,
        8584
      ],
      [
        11360,
        11391
      ],
      [
        42786,
        42887
      ],
      [
        42891,
        42972
      ],
      [
        42993,
        43007
      ],
      [
        43824,
        43866
      ],
      [
        43868,
        43876
      ],
      [
        43878,
        43881
      ],
      [
        64256,
        64262
      ],
      [
        65313,
        65338
      ],
      [
        65345,
        65370
      ],
      [
        67456,
        67461
      ],
      [
        67463,
        67504
      ],
      [
        67506,
        67514
      ],
      [
        119808,
        120831
      ],
      [
        122624,
        122654
      ],
      [
        122661,
        122666
      ]
    ]
  },
  "listeningRequired": true,
  "symbols": {
    "ɑn": {
      "ph": "an1",
      "carrier": "安"
    },
    "en": {
      "ph": "en1",
      "carrier": "恩"
    },
    "in": {
      "ph": "yin1",
      "carrier": "因"
    },
    "un": {
      "ph": "wen1",
      "carrier": "温"
    },
    "ün": {
      "ph": "yun1",
      "carrier": "晕"
    },
    "yuan": {
      "ph": "yuan1",
      "carrier": "冤"
    },
    "yin": {
      "ph": "yin1",
      "carrier": "因"
    },
    "yun": {
      "ph": "yun1",
      "carrier": "晕"
    },
    "yuán": {
      "ph": "yuan2",
      "carrier": "原"
    },
    "yīn": {
      "ph": "yin1",
      "carrier": "因"
    },
    "yùn": {
      "ph": "yun4",
      "carrier": "运"
    },
    "guān": {
      "ph": "guan1",
      "carrier": "关"
    },
    "kuān": {
      "ph": "kuan1",
      "carrier": "宽"
    },
    "huān": {
      "ph": "huan1",
      "carrier": "欢"
    },
    "juān": {
      "ph": "juan1",
      "carrier": "捐"
    },
    "quān": {
      "ph": "quan1",
      "carrier": "圈"
    },
    "xuān": {
      "ph": "xuan1",
      "carrier": "宣"
    },
    "wān": {
      "ph": "wan1",
      "carrier": "弯"
    },
    "yǎn": {
      "ph": "yan3",
      "carrier": "眼"
    },
    "nán": {
      "ph": "nan2",
      "carrier": "南"
    },
    "zhàn": {
      "ph": "zhan4",
      "carrier": "站"
    },
    "duǎn": {
      "ph": "duan3",
      "carrier": "短"
    },
    "rǎn": {
      "ph": "ran3",
      "carrier": "染"
    },
    "jiān": {
      "ph": "jian1",
      "carrier": "尖"
    },
    "nèn": {
      "ph": "nen4",
      "carrier": "嫩"
    },
    "chén": {
      "ph": "chen2",
      "carrier": "陈"
    },
    "kěn": {
      "ph": "ken3",
      "carrier": "肯"
    },
    "zhēn": {
      "ph": "zhen1",
      "carrier": "真"
    },
    "rén": {
      "ph": "ren2",
      "carrier": "人"
    },
    "wén": {
      "ph": "wen2",
      "carrier": "文"
    },
    "mín": {
      "ph": "min2",
      "carrier": "民"
    },
    "pīn": {
      "ph": "pin1",
      "carrier": "拼"
    },
    "nín": {
      "ph": "nin2",
      "carrier": "您"
    },
    "jìn": {
      "ph": "jin4",
      "carrier": "近"
    },
    "xīn": {
      "ph": "xin1",
      "carrier": "心"
    },
    "qīn": {
      "ph": "qin1",
      "carrier": "亲"
    },
    "chūn": {
      "ph": "chun1",
      "carrier": "春"
    },
    "rùn": {
      "ph": "run4",
      "carrier": "润"
    },
    "tūn": {
      "ph": "tun1",
      "carrier": "吞"
    },
    "hūn": {
      "ph": "hun1",
      "carrier": "昏"
    },
    "zhǔn": {
      "ph": "zhun3",
      "carrier": "准"
    },
    "lún": {
      "ph": "lun2",
      "carrier": "轮"
    },
    "jūn": {
      "ph": "jun1",
      "carrier": "军"
    },
    "qún": {
      "ph": "qun2",
      "carrier": "群"
    },
    "xún": {
      "ph": "xun2",
      "carrier": "寻"
    },
    "chuán": {
      "ph": "chuan2",
      "carrier": "船"
    }
  },
  "words": {},
  "approvalBoundary": {
    "recipeStatus": "registered-textbook-scoped-ssml-recipe-for-existing-operator-verification",
    "sourceScope": "pep-chinese-g1-upper-2022-standard / 20260924-directory-3 / u4-l4; printed51-53; five finals, three whole forms, three printed toned whole examples, six three-part whole outputs, 29 petal syllables and lun-chuan static writing phrase.",
    "providerReuse": "Unchanged Aliyun CosyVoice-v3-flash longanwen_v3 parameters, explicit py SSML, whole-token validation and original-WAV/PCM evidence. No new model, voice or provider route.",
    "humanReview": "not-performed-for-this-lesson",
    "humanListeningVerified": false,
    "perceptualToneVerified": false,
    "pronunciationApproved": false,
    "formalUseAllowed": false,
    "wholeTokenBoundary": "Each Latin run must be one exact registered token. No normalization, alpha-a/ASCII-a alias, combining marks, numeric tone spelling, unknown syllable, per-letter fallback or constructed wrong combination.",
    "baseFinalBoundary": "Exact U+0251 token ɑn uses an1; ASCII an is not an alias. Standalone in/un/ün use complete yin1/wen1/yun1 demonstration recipes, following the full-syllable orthography convention of registered i/u/ü. These new requests have no inherited pronunciation or perceptual approval.",
    "carrierBoundary": "Carrier characters are inert phoneme-tag payloads, never vocabulary, definitions or replacements in lesson text. Explicit ph comes from the frozen textbook pinyin target and tone, not a guessed homophone reading.",
    "componentBoundary": "Visible g/k/h/j/q/x, u/ü and ān are not separately voiced by the 231 frozen speeches. No component support is registered and no complete output is assembled from component audio.",
    "toneBoundary": "Untoned five finals and three whole forms are first-tone demonstrations only. Register the three printed whole examples and actual six three-part outputs, 29 petal syllables and chuán; no expanded four-tone rows or Cartesian combinations.",
    "neutralToneBoundary": "men appears only in the shared-reading scope, not in the finite speech inventory; it is not registered as men5 or any toned token. Natural Chinese 我们 remains in its full sentence and requires separate formal verification. Prior bo5/li5 exceptions do not apply.",
    "naturalChineseWords": "Blue-sky/cloud/grassland/forest words and all other Chinese remain natural sentence speech; words is empty and there is no exactTextSsml override. Printed pinyin not actually voiced by this draft is not added as an audio target.",
    "probeScope": "Three server-owned fixed source texts cover all 46 actual tokens in 48 positions: five finals and three base wholes; three printed toned wholes and six whole three-part outputs; 29 petal syllables and full lún chuán.",
    "scopeBoundary": "Derived from preserved authoring draft raw SHA256 557a1b5b7d4ec6560443d5cfdffb9ccf3c16c6b9619cb89098caf2eac73d467e: 231 speeches, 89 Latin-bearing speeches, 91 Latin occurrences, 46 unique tokens. Existing policies and material remain unchanged.",
    "publicationBoundary": "Registration is not provider acceptance, audible correctness, formal audio, review, publication or student acceptance. Initialize through the existing v2 operator evidence contract; actual formal speech, original media and browser play require independent review."
  }
} as const;

export const MIRA_TEXTBOOK_PINYIN_ANENINUNUN_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_ANENINUNUN_PRONUNCIATION_POLICY));

/** Additive IE UE ER whole-token recipe; registration is not an audio/listening approval. */
export const MIRA_TEXTBOOK_PINYIN_IEUEER_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-ieueer-ssml.v1",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "voice": "longanwen_v3",
    "format": "wav",
    "sample_rate": 24000,
    "enable_ssml": true,
    "rate": 1,
    "pitch": 1,
    "seed": 0,
    "language_hints": [
      "zh"
    ]
  },
  "textHandling": {
    "normalization": "none",
    "xmlEscape": "amp_lt_gt_quot_apos",
    "unsupportedLatin": "reject",
    "combiningMarks": "reject",
    "wrapper": "speak",
    "tokenization": "whole-latin-run-and-longest-chinese-word-v1",
    "latinRunRanges": [
      [
        48,
        57
      ],
      [
        65,
        90
      ],
      [
        97,
        122
      ],
      [
        170,
        170
      ],
      [
        186,
        186
      ],
      [
        192,
        214
      ],
      [
        216,
        246
      ],
      [
        248,
        696
      ],
      [
        736,
        740
      ],
      [
        7424,
        7461
      ],
      [
        7468,
        7516
      ],
      [
        7522,
        7525
      ],
      [
        7531,
        7543
      ],
      [
        7545,
        7614
      ],
      [
        7680,
        7935
      ],
      [
        8305,
        8305
      ],
      [
        8319,
        8319
      ],
      [
        8336,
        8348
      ],
      [
        8490,
        8491
      ],
      [
        8498,
        8498
      ],
      [
        8526,
        8526
      ],
      [
        8544,
        8584
      ],
      [
        11360,
        11391
      ],
      [
        42786,
        42887
      ],
      [
        42891,
        42972
      ],
      [
        42993,
        43007
      ],
      [
        43824,
        43866
      ],
      [
        43868,
        43876
      ],
      [
        43878,
        43881
      ],
      [
        64256,
        64262
      ],
      [
        65313,
        65338
      ],
      [
        65345,
        65370
      ],
      [
        67456,
        67461
      ],
      [
        67463,
        67504
      ],
      [
        67506,
        67514
      ],
      [
        119808,
        120831
      ],
      [
        122624,
        122654
      ],
      [
        122661,
        122666
      ]
    ]
  },
  "listeningRequired": true,
  "symbols": {
    "ie": {
      "ph": "ye1",
      "carrier": "椰"
    },
    "üe": {
      "ph": "yue1",
      "carrier": "约"
    },
    "er": {
      "ph": "er1",
      "carrier": "儿"
    },
    "ye": {
      "ph": "ye1",
      "carrier": "椰"
    },
    "yue": {
      "ph": "yue1",
      "carrier": "约"
    },
    "piě": {
      "ph": "pie3",
      "carrier": "撇"
    },
    "dié": {
      "ph": "die2",
      "carrier": "蝶"
    },
    "bié": {
      "ph": "bie2",
      "carrier": "别"
    },
    "xié": {
      "ph": "xie2",
      "carrier": "鞋"
    },
    "qiē": {
      "ph": "qie1",
      "carrier": "切"
    },
    "jiě": {
      "ph": "jie3",
      "carrier": "姐"
    },
    "lüè": {
      "ph": "lve4",
      "carrier": "略"
    },
    "nüè": {
      "ph": "nve4",
      "carrier": "虐"
    },
    "jué": {
      "ph": "jue2",
      "carrier": "觉"
    },
    "quē": {
      "ph": "que1",
      "carrier": "缺"
    },
    "xué": {
      "ph": "xue2",
      "carrier": "学"
    },
    "xiě": {
      "ph": "xie3",
      "carrier": "写"
    },
    "zuò": {
      "ph": "zuo4",
      "carrier": "作"
    },
    "yè": {
      "ph": "ye4",
      "carrier": "夜"
    },
    "méi": {
      "ph": "mei2",
      "carrier": "梅"
    },
    "xuě": {
      "ph": "xue3",
      "carrier": "雪"
    },
    "piāo": {
      "ph": "piao1",
      "carrier": "飘"
    },
    "měi": {
      "ph": "mei3",
      "carrier": "美"
    },
    "yuè": {
      "ph": "yue4",
      "carrier": "月"
    },
    "ér": {
      "ph": "er2",
      "carrier": "儿"
    },
    "huā": {
      "ph": "hua1",
      "carrier": "花"
    },
    "kāi": {
      "ph": "kai1",
      "carrier": "开"
    },
    "sè": {
      "ph": "se4",
      "carrier": "色"
    },
    "p": {
      "ph": "po1",
      "carrier": "坡"
    },
    "b": {
      "ph": "bo1",
      "carrier": "波"
    },
    "d": {
      "ph": "de1",
      "carrier": "的"
    },
    "l": {
      "ph": "le1",
      "carrier": "勒"
    },
    "n": {
      "ph": "ne1",
      "carrier": "呢"
    },
    "x": {
      "ph": "xi1",
      "carrier": "西"
    },
    "q": {
      "ph": "qi1",
      "carrier": "七"
    },
    "j": {
      "ph": "ji1",
      "carrier": "鸡"
    },
    "y": {
      "ph": "yi1",
      "carrier": "衣"
    }
  },
  "words": {},
  "approvalBoundary": {
    "recipeStatus": "registered-textbook-scoped-ssml-recipe-for-existing-operator-verification",
    "sourceScope": "pep-chinese-g1-upper-2022-standard / 20260924-directory-3 / u4-l3; printed49-50; five base/whole forms, eleven printed whole syllables, xiě zuò yè, three picture phrases, yuè and ér.",
    "providerReuse": "Unchanged Aliyun CosyVoice-v3-flash longanwen_v3 parameters, py SSML and strict whole-token recipe; existing approved recipe is not a human verdict on new files.",
    "humanReview": "not-performed-for-this-lesson",
    "humanListeningVerified": false,
    "perceptualToneVerified": false,
    "pronunciationApproved": false,
    "formalUseAllowed": false,
    "wholeTokenBoundary": "Every Latin run is one complete registered token; no normalization, numeric-tone spellings, combining marks, per-letter fallback, unknown syllables or synthesized wrong combinations.",
    "componentBoundary": "p/b/d/l/n/x/q/j are support call names for visible P5-P7 components; y is only for P8/P9 static-form description. They do not authorize initial-plus-final audio assembly or claim short-consonant performance. Written iě/ié/iē/üè/ué/uē remain visual components, not independent audio targets.",
    "toneBoundary": "ie and ye use ye1; üe and yue use yue1; er uses er1 as explicitly requested base demonstration. Only printed actual syllable tones are added, never full four-tone rows. 儿 is an inert carrier for er1; its lexical er2 reading is separately encoded for ér.",
    "umlautBoundary": "lüè/nüè propose lve4/nve4, extending the same v spelling convention as registered nv3/lv2; provider acceptance and audible results for these new strings have not been observed. jué/quē/xué use complete jue2/que1/xue2, never jv/qv/xv fallback.",
    "naturalChineseWords": "Ordinary Chinese remains natural speech; 梅花开/雪花飘/夜色美 are not whole-word overrides. Their printed pinyin tokens are separately whitelisted. No unknown Chinese-word phoneme override is guessed.",
    "publicationBoundary": "No prior lesson ASR exception, real audio receipt, human acceptance or published status is inherited. Initialize through the existing v2 operator evidence contract, then verify actual formal audio and browser play separately."
  }
} as const;

export const MIRA_TEXTBOOK_PINYIN_IEUEER_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_IEUEER_PRONUNCIATION_POLICY));

export const MIRA_TEXTBOOK_PINYIN_AOUIU_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_AOUIU_PRONUNCIATION_POLICY));
export const MIRA_TEXTBOOK_PINYIN_AIEIUI_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_AIEIUI_PRONUNCIATION_POLICY));
export const MIRA_TEXTBOOK_PINYIN_AIEIUI_V4_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_AIEIUI_V4_PRONUNCIATION_POLICY));
/** Exact back-nasal lesson recipe; registration is not audio or listening approval. */
export const MIRA_TEXTBOOK_PINYIN_ANGENGINGONG_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-angengingong-ssml.v1",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "voice": "longanwen_v3",
    "format": "wav",
    "sample_rate": 24000,
    "enable_ssml": true,
    "rate": 1,
    "pitch": 1,
    "seed": 0,
    "language_hints": [
      "zh"
    ]
  },
  "textHandling": {
    "normalization": "none",
    "xmlEscape": "amp_lt_gt_quot_apos",
    "unsupportedLatin": "reject",
    "combiningMarks": "reject",
    "wrapper": "speak",
    "tokenization": "whole-latin-run-and-longest-chinese-word-v1",
    "latinRunRanges": [
      [
        48,
        57
      ],
      [
        65,
        90
      ],
      [
        97,
        122
      ],
      [
        170,
        170
      ],
      [
        186,
        186
      ],
      [
        192,
        214
      ],
      [
        216,
        246
      ],
      [
        248,
        696
      ],
      [
        736,
        740
      ],
      [
        7424,
        7461
      ],
      [
        7468,
        7516
      ],
      [
        7522,
        7525
      ],
      [
        7531,
        7543
      ],
      [
        7545,
        7614
      ],
      [
        7680,
        7935
      ],
      [
        8305,
        8305
      ],
      [
        8319,
        8319
      ],
      [
        8336,
        8348
      ],
      [
        8490,
        8491
      ],
      [
        8498,
        8498
      ],
      [
        8526,
        8526
      ],
      [
        8544,
        8584
      ],
      [
        11360,
        11391
      ],
      [
        42786,
        42887
      ],
      [
        42891,
        42972
      ],
      [
        42993,
        43007
      ],
      [
        43824,
        43866
      ],
      [
        43868,
        43876
      ],
      [
        43878,
        43881
      ],
      [
        64256,
        64262
      ],
      [
        65313,
        65338
      ],
      [
        65345,
        65370
      ],
      [
        67456,
        67461
      ],
      [
        67463,
        67504
      ],
      [
        67506,
        67514
      ],
      [
        119808,
        120831
      ],
      [
        122624,
        122654
      ],
      [
        122661,
        122666
      ]
    ]
  },
  "listeningRequired": true,
  "symbols": {
    "ɑng": {
      "ph": "ang1",
      "carrier": "肮"
    },
    "eng": {
      "ph": "eng1",
      "carrier": "鞥"
    },
    "ing": {
      "ph": "ying1",
      "carrier": "英"
    },
    "ong": {
      "ph": "ong1",
      "carrier": "嗡"
    },
    "ying": {
      "ph": "ying1",
      "carrier": "英"
    },
    "bāng": {
      "ph": "bang1",
      "carrier": "帮"
    },
    "huáng": {
      "ph": "huang2",
      "carrier": "黄"
    },
    "qiáng": {
      "ph": "qiang2",
      "carrier": "墙"
    },
    "chuāng": {
      "ph": "chuang1",
      "carrier": "窗"
    },
    "rēng": {
      "ph": "reng1",
      "carrier": "扔"
    },
    "héng": {
      "ph": "heng2",
      "carrier": "横"
    },
    "fēng": {
      "ph": "feng1",
      "carrier": "风"
    },
    "dēng": {
      "ph": "deng1",
      "carrier": "灯"
    },
    "jǐng": {
      "ph": "jing3",
      "carrier": "井"
    },
    "bǐng": {
      "ph": "bing3",
      "carrier": "饼"
    },
    "tīng": {
      "ph": "ting1",
      "carrier": "听"
    },
    "qīng": {
      "ph": "qing1",
      "carrier": "青"
    },
    "hǒng": {
      "ph": "hong3",
      "carrier": "哄"
    },
    "zhōng": {
      "ph": "zhong1",
      "carrier": "中"
    },
    "sòng": {
      "ph": "song4",
      "carrier": "送"
    },
    "qióng": {
      "ph": "qiong2",
      "carrier": "穷"
    },
    "míng": {
      "ph": "ming2",
      "carrier": "明"
    },
    "liàng": {
      "ph": "liang4",
      "carrier": "亮"
    },
    "bīng": {
      "ph": "bing1",
      "carrier": "冰"
    },
    "zì": {
      "ph": "zi4",
      "carrier": "字"
    },
    "xíng": {
      "ph": "xing2",
      "carrier": "行"
    },
    "chē": {
      "ph": "che1",
      "carrier": "车"
    }
  },
  "words": {},
  "approvalBoundary": {
    "recipeStatus": "local-unregistered-textbook-scoped-ssml-candidate-not-provider-tested",
    "sourceScope": "pep-chinese-g1-upper-2022-standard / 20260924-directory-3 / u4-l5; printed54-55; four finals and whole ying, 16 printed syllables, ming-liang static writing phrase and four recognition-character syllables actually voiced in the preserved draft.",
    "providerReuse": "Unchanged Aliyun cosyvoice-v3-flash / longanwen_v3 / SpeechSynthesizer / 24kHz mono 16-bit WAV / seed0 rate1 pitch1 zh, explicit py SSML; no new provider/model/voice.",
    "humanReview": "not-performed-for-this-lesson",
    "humanListeningVerified": false,
    "perceptualToneVerified": false,
    "pronunciationApproved": false,
    "formalUseAllowed": false,
    "wholeTokenBoundary": "Each Latin run must match one of these exact 27 tokens. No normalization, alpha-a/ASCII-a alias, numeric-tone input, combining marks, per-letter fallback, assembled component speech or new Cartesian combination.",
    "baseFinalBoundary": "Exact U+0251 ɑng proposes ang1. ing and whole ying propose complete ying1 following the earlier in/yin full-syllable recipe convention. Untoned demonstrations are first-tone recipes, not expanded four-tone teaching.",
    "unverifiedBareFinalBoundary": "eng1 and ong1 are proposed direct py values only: no existing registered policy or real protocol/audio evidence proves provider support. The inert 鞥/嗡 payloads are not natural-word fallback recipes or approval evidence. Never replace ong with weng1, hong1, a different final, or a chopped syllable. Provider acceptance and perceptual pronunciation remain pending.",
    "reusedRecipeBoundary": "Only chē=che1/车 from registered zhchshr.v1 and zì=zi4/字 from registered garden3.v2 are byte-identical recipe entries backed by existing formal WAV. Their old full sentences differ from L5; reuse the recipe, not cropped or re-labelled old audio or inherited human approval.",
    "carrierBoundary": "Carrier characters are inert phoneme-tag payloads; they are not lesson vocabulary, definitions or replacements for the source text. ph comes from the exact target and tone. Any ignored/unsupported tag is a failure, never an allowed carrier-reading fallback.",
    "componentBoundary": "No independently voiced a/e/i/o/n/ng/g/y, decomposed syllable or light-short initial is in this finite speech inventory; no support is added for visual components.",
    "naturalChineseWords": "Sports words, the contextual 自行车/行 and bridge/shared-reading narration stay natural Chinese in full sentences; words is empty, no exactTextSsml override. They still require formal sentence verification. Printed sports/poem pinyin not spoken as Latin by the draft is not added.",
    "toneBoundary": "Register only 27 actual unique Latin tokens, including the 16 printed syllables; qióng appears twice. Do not add a four-tone table, standalone consonant, poem token, unvoiced decomposition, neutral-tone exception or printed-but-unspoken token.",
    "protocolBoundary": "This is an offline candidate only. No new probe audio was generated or sent. A server-owned fixed initial probe contract covering the actual finite inventory and the existing initializer registration must be reviewed before any formal first-profile initialization.",
    "scopeBoundary": "Derived only from preserved authoring draft raw SHA256 8e4b5ab674e0751f368098430ab797f85add833b7f415b2fb32e6bca5085fdfe: 141 speech actions, 27 Latin-bearing actions, 28 occurrences, 27 unique tokens. This inventory reference is not an adopted source/core/audio-plan binding. Existing policies and audio remain unchanged.",
    "publicationBoundary": "Local drafting is not registration, provider acceptance, audible correctness, formal audio, human listening, tone approval, review, publication or student acceptance. Old unresolved-ASR acceptance does not apply to this lesson."
  }
} as const;

export const MIRA_TEXTBOOK_PINYIN_ANGENGINGONG_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_ANGENGINGONG_PRONUNCIATION_POLICY));

/** Garden four exact inventory; registration is not current-lesson audio approval. */
export const MIRA_TEXTBOOK_PINYIN_GARDEN4_PRONUNCIATION_POLICY = {
  "policyVersion": "mira.textbook.pinyin-garden4-ssml.v1",
  "subject": "chinese",
  "providerId": "aliyun-cosyvoice",
  "modelId": "cosyvoice-v3-flash",
  "voiceId": "longanwen_v3",
  "endpointPath": "/services/audio/tts/SpeechSynthesizer",
  "inputParameters": {
    "enable_ssml": true,
    "format": "wav",
    "language_hints": [
      "zh"
    ],
    "pitch": 1,
    "rate": 1,
    "sample_rate": 24000,
    "seed": 0,
    "voice": "longanwen_v3"
  },
  "textHandling": {
    "combiningMarks": "reject",
    "latinRunRanges": [
      [
        48,
        57
      ],
      [
        65,
        90
      ],
      [
        97,
        122
      ],
      [
        170,
        170
      ],
      [
        186,
        186
      ],
      [
        192,
        214
      ],
      [
        216,
        246
      ],
      [
        248,
        696
      ],
      [
        736,
        740
      ],
      [
        7424,
        7461
      ],
      [
        7468,
        7516
      ],
      [
        7522,
        7525
      ],
      [
        7531,
        7543
      ],
      [
        7545,
        7614
      ],
      [
        7680,
        7935
      ],
      [
        8305,
        8305
      ],
      [
        8319,
        8319
      ],
      [
        8336,
        8348
      ],
      [
        8490,
        8491
      ],
      [
        8498,
        8498
      ],
      [
        8526,
        8526
      ],
      [
        8544,
        8584
      ],
      [
        11360,
        11391
      ],
      [
        42786,
        42887
      ],
      [
        42891,
        42972
      ],
      [
        42993,
        43007
      ],
      [
        43824,
        43866
      ],
      [
        43868,
        43876
      ],
      [
        43878,
        43881
      ],
      [
        64256,
        64262
      ],
      [
        65313,
        65338
      ],
      [
        65345,
        65370
      ],
      [
        67456,
        67461
      ],
      [
        67463,
        67504
      ],
      [
        67506,
        67514
      ],
      [
        119808,
        120831
      ],
      [
        122624,
        122654
      ],
      [
        122661,
        122666
      ]
    ],
    "normalization": "none",
    "tokenization": "whole-latin-run-and-longest-chinese-word-v1",
    "unsupportedLatin": "reject",
    "wrapper": "speak",
    "xmlEscape": "amp_lt_gt_quot_apos"
  },
  "listeningRequired": true,
  "symbols": {
    "yǎn": {
      "carrier": "眼",
      "ph": "yan3"
    },
    "yuǎn": {
      "ph": "yuan3",
      "carrier": "远"
    },
    "yīn": {
      "carrier": "因",
      "ph": "yin1"
    },
    "yīng": {
      "carrier": "英",
      "ph": "ying1"
    },
    "jiǎn": {
      "ph": "jian3",
      "carrier": "剪"
    },
    "juǎn": {
      "ph": "juan3",
      "carrier": "卷"
    },
    "zuān": {
      "ph": "zuan1",
      "carrier": "钻"
    },
    "zhuān": {
      "ph": "zhuan1",
      "carrier": "砖"
    },
    "chán": {
      "ph": "chan2",
      "carrier": "蝉"
    },
    "chuán": {
      "carrier": "船",
      "ph": "chuan2"
    },
    "chuáng": {
      "ph": "chuang2",
      "carrier": "床"
    },
    "b": {
      "carrier": "波",
      "ph": "bo1"
    },
    "p": {
      "carrier": "坡",
      "ph": "po1"
    },
    "m": {
      "carrier": "摸",
      "ph": "mo1"
    },
    "f": {
      "carrier": "佛",
      "ph": "fo1"
    },
    "d": {
      "carrier": "的",
      "ph": "de1"
    },
    "t": {
      "carrier": "特",
      "ph": "te1"
    },
    "n": {
      "carrier": "呢",
      "ph": "ne1"
    },
    "l": {
      "carrier": "勒",
      "ph": "le1"
    },
    "g": {
      "carrier": "哥",
      "ph": "ge1"
    },
    "k": {
      "carrier": "科",
      "ph": "ke1"
    },
    "h": {
      "carrier": "喝",
      "ph": "he1"
    },
    "j": {
      "carrier": "鸡",
      "ph": "ji1"
    },
    "q": {
      "carrier": "七",
      "ph": "qi1"
    },
    "x": {
      "carrier": "西",
      "ph": "xi1"
    },
    "zh": {
      "carrier": "知",
      "ph": "zhi1"
    },
    "ch": {
      "carrier": "吃",
      "ph": "chi1"
    },
    "sh": {
      "carrier": "诗",
      "ph": "shi1"
    },
    "r": {
      "carrier": "日",
      "ph": "ri1"
    },
    "z": {
      "carrier": "资",
      "ph": "zi1"
    },
    "c": {
      "carrier": "疵",
      "ph": "ci1"
    },
    "s": {
      "carrier": "丝",
      "ph": "si1"
    },
    "y": {
      "carrier": "衣",
      "ph": "yi1"
    },
    "w": {
      "carrier": "乌",
      "ph": "wu1"
    },
    "a": {
      "carrier": "啊",
      "ph": "a1"
    },
    "o": {
      "carrier": "哦",
      "ph": "o1"
    },
    "e": {
      "carrier": "鹅",
      "ph": "e1"
    },
    "i": {
      "carrier": "衣",
      "ph": "yi1"
    },
    "u": {
      "carrier": "乌",
      "ph": "wu1"
    },
    "ü": {
      "carrier": "迂",
      "ph": "yu1"
    },
    "ai": {
      "carrier": "哀",
      "ph": "ai1"
    },
    "ei": {
      "carrier": "诶",
      "ph": "ei1"
    },
    "ui": {
      "carrier": "威",
      "ph": "wei1"
    },
    "ao": {
      "carrier": "凹",
      "ph": "ao1"
    },
    "ou": {
      "carrier": "欧",
      "ph": "ou1"
    },
    "iu": {
      "carrier": "优",
      "ph": "you1"
    },
    "ie": {
      "carrier": "椰",
      "ph": "ye1"
    },
    "üe": {
      "carrier": "约",
      "ph": "yue1"
    },
    "er": {
      "carrier": "儿",
      "ph": "er1"
    },
    "an": {
      "carrier": "安",
      "ph": "an1"
    },
    "en": {
      "carrier": "恩",
      "ph": "en1"
    },
    "in": {
      "carrier": "因",
      "ph": "yin1"
    },
    "un": {
      "carrier": "温",
      "ph": "wen1"
    },
    "ün": {
      "carrier": "晕",
      "ph": "yun1"
    },
    "ang": {
      "carrier": "肮",
      "ph": "ang1"
    },
    "eng": {
      "carrier": "鞥",
      "ph": "eng1"
    },
    "ing": {
      "carrier": "英",
      "ph": "ying1"
    },
    "ong": {
      "carrier": "嗡",
      "ph": "ong1"
    },
    "zhi": {
      "carrier": "知",
      "ph": "zhi1"
    },
    "chi": {
      "carrier": "吃",
      "ph": "chi1"
    },
    "shi": {
      "carrier": "诗",
      "ph": "shi1"
    },
    "ri": {
      "carrier": "日",
      "ph": "ri1"
    },
    "zi": {
      "carrier": "资",
      "ph": "zi1"
    },
    "ci": {
      "carrier": "疵",
      "ph": "ci1"
    },
    "si": {
      "carrier": "丝",
      "ph": "si1"
    },
    "yi": {
      "carrier": "衣",
      "ph": "yi1"
    },
    "wu": {
      "carrier": "乌",
      "ph": "wu1"
    },
    "yu": {
      "carrier": "迂",
      "ph": "yu1"
    },
    "ye": {
      "carrier": "椰",
      "ph": "ye1"
    },
    "yue": {
      "carrier": "约",
      "ph": "yue1"
    },
    "yuan": {
      "carrier": "冤",
      "ph": "yuan1"
    },
    "yin": {
      "carrier": "因",
      "ph": "yin1"
    },
    "yun": {
      "carrier": "晕",
      "ph": "yun1"
    },
    "ying": {
      "carrier": "英",
      "ph": "ying1"
    }
  },
  "words": {
    "谁": {
      "ph": "shui2",
      "carrier": "谁"
    }
  },
  "approvalBoundary": {
    "recipeStatus": "registered-textbook-scoped-ssml-recipe-pending-current-lesson-probes-and-formal-audio-review",
    "sourceScope": "pep-chinese-g1-upper-2022-standard / 20260924-directory-3 / u4-l6; 人教2024年8月一年级上册语文园地四 printed56–59. Exact voiced inventory: 11 contrast syllables, 23 initials, 24 finals and 16 whole syllables; 74 unique Latin tokens.",
    "sourceDraftSha256": "9ad55554474202dd8ad506e68c7a7a0beda51a455e62869fbb9252575377161e",
    "sourceSpeechInventorySha256": "7c80ff6fada2d1d9943c9709f6cb4081bc979804d8c753aa1f132de95262b376",
    "providerReuse": "Unchanged Aliyun cosyvoice-v3-flash / longanwen_v3 / py SSML / 24kHz WAV / seed0 rate1 pitch1 zh. Reuse equal registered symbol recipes, never prior lesson files, receipts or listening verdicts.",
    "providerDocumentation": "https://help.aliyun.com/en/model-studio/ssml-latex-user-guide",
    "humanReview": "not-performed-for-this-lesson",
    "humanListeningVerified": false,
    "perceptualToneVerified": false,
    "pronunciationApproved": false,
    "formalUseAllowed": false,
    "wholeTokenBoundary": "Every Latin run must be one exact registered token. No Unicode normalization, combining marks, numeric-tone spellings, unknown tokens, per-letter fallback, concatenated component speech or Cartesian tone expansion.",
    "asciiBoundary": "a/ai/an/ang/ao are explicitly registered because these exact ASCII spellings occur in the frozen speech inventory. ai/an/ang/ao reuse the same recipe as existing ɑi/ɑn/ɑng/ɑo; this is an explicit entry, not normalization. Unlisted alpha-a aliases remain rejected.",
    "umlautBoundary": "yuǎn and juǎn are complete yuan3/juan3 recipes; written u after y/j follows the printed orthography and is never assembled as wu or j+u fragments. jiǎn is jian3. No alternate decomposition is allowed.",
    "newWholeSyllableBoundary": "yuan3/jian3/juan3/zuan1/zhuan1/chan2/chuang2 and the new exact yīng spelling are pending real current-lesson protocol and perceptual review. Explicit ph reflects the printed token/tone; carrier glyphs are inert payload, not vocabulary or permission for carrier-reading fallback.",
    "initialBoundary": "The 23 initial recipes preserve existing call-name recipes. Their protocol/WAV probes do not establish light-short consonant delivery. Actual formal table narration needs separate acoustic and browser review; no shortened or chopped old audio may be reused.",
    "bareFinalBoundary": "eng1/ong1 and the existing final recipes have no inherited approval in this lesson. Provider acceptance or audible accuracy must be observed; never replace ong with weng/hong or another sound to pass a check.",
    "naturalChineseWords": "Only the exact Chinese 谁 is overridden to shui2 within this lesson policy, following the printed 悯农 谁知 annotation; other Chinese remains natural sentence text. This override is not global and has no inherited ASR or human exception.",
    "probeScope": "Four server-owned fixed probes: 11 contrast tokens plus 谁知盘中餐 context; 23 initials; 24 finals; 16 whole syllables. Together they cover all 74 actual Latin tokens and the one Chinese-word override in 75 phoneme positions. Probe bytes are evidence only, never formal lesson media.",
    "publicationBoundary": "Registration is neither provider acceptance, audio generation, human listening, tone approval, review, publication nor student acceptance. Initialize with exact new probe evidence, then verify formal audio and real browser play. No prior lesson unresolved-ASR exemption or exactTextSsml override is inherited."
  }
} as const;

export const MIRA_TEXTBOOK_PINYIN_GARDEN4_PRONUNCIATION_POLICY_SHA256 = sha(canonicalJson(MIRA_TEXTBOOK_PINYIN_GARDEN4_PRONUNCIATION_POLICY));

type WholeTokenPolicy = typeof MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY | typeof MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY
  | typeof MIRA_TEXTBOOK_PINYIN_GARDEN2_PRONUNCIATION_POLICY | typeof MIRA_TEXTBOOK_PINYIN_GKH_PRONUNCIATION_POLICY
  | typeof MIRA_TEXTBOOK_PINYIN_JQX_PRONUNCIATION_POLICY | typeof MIRA_TEXTBOOK_PINYIN_ZCS_PRONUNCIATION_POLICY
  | typeof MIRA_TEXTBOOK_PINYIN_ZCS_V2_PRONUNCIATION_POLICY
  | typeof MIRA_TEXTBOOK_PINYIN_ZHCHSHR_PRONUNCIATION_POLICY
  | typeof MIRA_TEXTBOOK_PINYIN_YW_PRONUNCIATION_POLICY
  | typeof MIRA_TEXTBOOK_PINYIN_GARDEN3_PRONUNCIATION_POLICY
  | typeof MIRA_TEXTBOOK_PINYIN_GARDEN3_V2_PRONUNCIATION_POLICY
  | typeof MIRA_TEXTBOOK_PINYIN_AIEIUI_PRONUNCIATION_POLICY
  | typeof MIRA_TEXTBOOK_PINYIN_AIEIUI_V4_PRONUNCIATION_POLICY
  | typeof MIRA_TEXTBOOK_PINYIN_AOUIU_PRONUNCIATION_POLICY
  | typeof MIRA_TEXTBOOK_PINYIN_IEUEER_PRONUNCIATION_POLICY
  | typeof MIRA_TEXTBOOK_PINYIN_ANENINUNUN_PRONUNCIATION_POLICY
  | typeof MIRA_TEXTBOOK_PINYIN_ANGENGINGONG_PRONUNCIATION_POLICY
  | typeof MIRA_TEXTBOOK_PINYIN_GARDEN4_PRONUNCIATION_POLICY;
type RegisteredPolicy = typeof MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY | typeof MIRA_TEXTBOOK_PINYIN_IUU_PRONUNCIATION_POLICY | WholeTokenPolicy;

// Only server-owned recipes can enter this registry. A caller supplies an
// identity, never provider settings, an SSML template, or a symbol table.
const REGISTERED_POLICIES = new Map<string, { policy: RegisteredPolicy; sha256: string }>([
  [MIRA_TEXTBOOK_PINYIN_GARDEN4_PRONUNCIATION_POLICY.policyVersion, { policy: MIRA_TEXTBOOK_PINYIN_GARDEN4_PRONUNCIATION_POLICY, sha256: MIRA_TEXTBOOK_PINYIN_GARDEN4_PRONUNCIATION_POLICY_SHA256 }],
  [MIRA_TEXTBOOK_PINYIN_ANGENGINGONG_PRONUNCIATION_POLICY.policyVersion, { policy: MIRA_TEXTBOOK_PINYIN_ANGENGINGONG_PRONUNCIATION_POLICY, sha256: MIRA_TEXTBOOK_PINYIN_ANGENGINGONG_PRONUNCIATION_POLICY_SHA256 }],
  [MIRA_TEXTBOOK_PINYIN_ANENINUNUN_PRONUNCIATION_POLICY.policyVersion, { policy: MIRA_TEXTBOOK_PINYIN_ANENINUNUN_PRONUNCIATION_POLICY, sha256: MIRA_TEXTBOOK_PINYIN_ANENINUNUN_PRONUNCIATION_POLICY_SHA256 }],
  [MIRA_TEXTBOOK_PINYIN_IEUEER_PRONUNCIATION_POLICY.policyVersion, { policy: MIRA_TEXTBOOK_PINYIN_IEUEER_PRONUNCIATION_POLICY, sha256: MIRA_TEXTBOOK_PINYIN_IEUEER_PRONUNCIATION_POLICY_SHA256 }],
  [MIRA_TEXTBOOK_PINYIN_AOUIU_PRONUNCIATION_POLICY.policyVersion, { policy: MIRA_TEXTBOOK_PINYIN_AOUIU_PRONUNCIATION_POLICY, sha256: MIRA_TEXTBOOK_PINYIN_AOUIU_PRONUNCIATION_POLICY_SHA256 }],
  [MIRA_TEXTBOOK_PINYIN_AIEIUI_PRONUNCIATION_POLICY.policyVersion, { policy: MIRA_TEXTBOOK_PINYIN_AIEIUI_PRONUNCIATION_POLICY, sha256: MIRA_TEXTBOOK_PINYIN_AIEIUI_PRONUNCIATION_POLICY_SHA256 }],
  [MIRA_TEXTBOOK_PINYIN_AIEIUI_V4_PRONUNCIATION_POLICY.policyVersion, { policy: MIRA_TEXTBOOK_PINYIN_AIEIUI_V4_PRONUNCIATION_POLICY, sha256: MIRA_TEXTBOOK_PINYIN_AIEIUI_V4_PRONUNCIATION_POLICY_SHA256 }],
  [MIRA_TEXTBOOK_PINYIN_GARDEN3_V2_PRONUNCIATION_POLICY.policyVersion, { policy: MIRA_TEXTBOOK_PINYIN_GARDEN3_V2_PRONUNCIATION_POLICY, sha256: MIRA_TEXTBOOK_PINYIN_GARDEN3_V2_PRONUNCIATION_POLICY_SHA256 }],
  [MIRA_TEXTBOOK_PINYIN_GARDEN3_PRONUNCIATION_POLICY.policyVersion, { policy: MIRA_TEXTBOOK_PINYIN_GARDEN3_PRONUNCIATION_POLICY, sha256: MIRA_TEXTBOOK_PINYIN_GARDEN3_PRONUNCIATION_POLICY_SHA256 }],
  [MIRA_TEXTBOOK_PINYIN_YW_PRONUNCIATION_POLICY.policyVersion, { policy: MIRA_TEXTBOOK_PINYIN_YW_PRONUNCIATION_POLICY, sha256: MIRA_TEXTBOOK_PINYIN_YW_PRONUNCIATION_POLICY_SHA256 }],
  [MIRA_TEXTBOOK_PINYIN_ZHCHSHR_PRONUNCIATION_POLICY.policyVersion, {
    policy: MIRA_TEXTBOOK_PINYIN_ZHCHSHR_PRONUNCIATION_POLICY, sha256: MIRA_TEXTBOOK_PINYIN_ZHCHSHR_PRONUNCIATION_POLICY_SHA256,
  }],
  [MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY.policyVersion, {
    policy: MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY,
    sha256: MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY_SHA256,
  }],
  [MIRA_TEXTBOOK_PINYIN_IUU_PRONUNCIATION_POLICY.policyVersion, {
    policy: MIRA_TEXTBOOK_PINYIN_IUU_PRONUNCIATION_POLICY,
    sha256: MIRA_TEXTBOOK_PINYIN_IUU_PRONUNCIATION_POLICY_SHA256,
  }],
  [MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY.policyVersion, {
    policy: MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY,
    sha256: MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY_SHA256,
  }],
  [MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY.policyVersion, {
    policy: MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY,
    sha256: MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY_SHA256,
  }],
  [MIRA_TEXTBOOK_PINYIN_GARDEN2_PRONUNCIATION_POLICY.policyVersion, {
    policy: MIRA_TEXTBOOK_PINYIN_GARDEN2_PRONUNCIATION_POLICY,
    sha256: MIRA_TEXTBOOK_PINYIN_GARDEN2_PRONUNCIATION_POLICY_SHA256,
  }],
  [MIRA_TEXTBOOK_PINYIN_GKH_PRONUNCIATION_POLICY.policyVersion, {
    policy: MIRA_TEXTBOOK_PINYIN_GKH_PRONUNCIATION_POLICY,
    sha256: MIRA_TEXTBOOK_PINYIN_GKH_PRONUNCIATION_POLICY_SHA256,
  }],
  [MIRA_TEXTBOOK_PINYIN_JQX_PRONUNCIATION_POLICY.policyVersion, {
    policy: MIRA_TEXTBOOK_PINYIN_JQX_PRONUNCIATION_POLICY,
    sha256: MIRA_TEXTBOOK_PINYIN_JQX_PRONUNCIATION_POLICY_SHA256,
  }],
  [MIRA_TEXTBOOK_PINYIN_ZCS_PRONUNCIATION_POLICY.policyVersion, {
    policy: MIRA_TEXTBOOK_PINYIN_ZCS_PRONUNCIATION_POLICY,
    sha256: MIRA_TEXTBOOK_PINYIN_ZCS_PRONUNCIATION_POLICY_SHA256,
  }],
  [MIRA_TEXTBOOK_PINYIN_ZCS_V2_PRONUNCIATION_POLICY.policyVersion, {
    policy: MIRA_TEXTBOOK_PINYIN_ZCS_V2_PRONUNCIATION_POLICY,
    sha256: MIRA_TEXTBOOK_PINYIN_ZCS_V2_PRONUNCIATION_POLICY_SHA256,
  }],
]);

function registeredPolicy(version: unknown) {
  if (typeof version !== 'string') throw new Error('Missing textbook pinyin policy version');
  const registered = REGISTERED_POLICIES.get(version);
  if (!registered) throw new Error('Unknown textbook pinyin policy version');
  return registered;
}

export interface MiraTextbookPinyinPronunciationProfile {
  policyVersion: RegisteredPolicy['policyVersion'];
  policySha256: string;
  ssmlSha256: string;
}
export interface MiraTextbookPinyinProviderPronunciation extends MiraTextbookPinyinPronunciationProfile {
  sourceTextSha256: string;
  providerBodySha256: string;
  providerId: typeof MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY.providerId;
  modelId: typeof MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY.modelId;
  voiceId: typeof MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY.voiceId;
}

const XML_ENTITIES: Record<string, string> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
};

/** Code-point cursor, shared fixed Latin ranges, and longest whole Chinese words.
 * Unknown runs cannot fall back to individually supported consonants/vowels. */
function wholeTokenParts(text: string, policy: WholeTokenPolicy): string[] {
  const characters = Array.from(text);
  const latin = (character: string) => policy.textHandling.latinRunRanges.some(
    ([start, end]) => character.codePointAt(0)! >= start && character.codePointAt(0)! <= end,
  );
  const symbols: Record<string, { ph: string; carrier: string }> = policy.symbols;
  const words: Record<string, { ph: string; carrier: string }> = policy.words;
  const wordKeys = Object.keys(words).sort((a, b) => Array.from(b).length - Array.from(a).length || (a < b ? -1 : a > b ? 1 : 0));
  const parts: string[] = [];
  for (let index = 0; index < characters.length;) {
    const character = characters[index];
    if (/\p{Mark}/u.test(character) || (/\p{Cc}/u.test(character) && !/[\n\r\t]/u.test(character)))
      throw new Error('Invalid textbook pinyin mark or control character');
    let token: string | undefined;
    let entry: { ph: string; carrier: string };
    if (latin(character)) {
      let end = index + 1;
      while (end < characters.length && latin(characters[end])) end += 1;
      token = characters.slice(index, end).join('');
      if (!Object.hasOwn(symbols, token)) throw new Error('Unsupported complete textbook pinyin token');
      entry = symbols[token];
    } else {
      token = wordKeys.find(word => characters.slice(index, index + Array.from(word).length).join('') === word);
      if (token === undefined) {
        parts.push(XML_ENTITIES[character] ?? character);
        index += 1;
        continue;
      }
      entry = words[token];
    }
    parts.push(`<phoneme alphabet="py" ph="${entry.ph}">${entry.carrier}</phoneme>`);
    index += Array.from(token).length;
  }
  return parts;
}

export function prepareMiraTextbookPinyinPronunciation(
  text: string, policyVersion: unknown = MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY.policyVersion,
) {
  if (!text || text !== text.trim() || text.length > 8000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text))
    throw new Error('Invalid textbook pinyin text');
  const { policy, sha256: policySha256 } = registeredPolicy(policyVersion);
  const symbols: Record<string, { ph: string; carrier: string }> = policy.symbols;
  const parts = policy.policyVersion === MIRA_TEXTBOOK_PINYIN_BPMF_PRONUNCIATION_POLICY.policyVersion
      || policy.policyVersion === MIRA_TEXTBOOK_PINYIN_DTNL_PRONUNCIATION_POLICY.policyVersion
      || policy.policyVersion === MIRA_TEXTBOOK_PINYIN_GARDEN2_PRONUNCIATION_POLICY.policyVersion
      || policy.policyVersion === MIRA_TEXTBOOK_PINYIN_GKH_PRONUNCIATION_POLICY.policyVersion
      || policy.policyVersion === MIRA_TEXTBOOK_PINYIN_JQX_PRONUNCIATION_POLICY.policyVersion
      || policy.policyVersion === MIRA_TEXTBOOK_PINYIN_ZCS_PRONUNCIATION_POLICY.policyVersion
      || policy.policyVersion === MIRA_TEXTBOOK_PINYIN_ZCS_V2_PRONUNCIATION_POLICY.policyVersion
      || policy.policyVersion === MIRA_TEXTBOOK_PINYIN_ZHCHSHR_PRONUNCIATION_POLICY.policyVersion
      || policy.policyVersion === MIRA_TEXTBOOK_PINYIN_YW_PRONUNCIATION_POLICY.policyVersion
      || policy.policyVersion === MIRA_TEXTBOOK_PINYIN_GARDEN3_PRONUNCIATION_POLICY.policyVersion
      || policy.policyVersion === MIRA_TEXTBOOK_PINYIN_GARDEN3_V2_PRONUNCIATION_POLICY.policyVersion
      || policy.policyVersion === MIRA_TEXTBOOK_PINYIN_AIEIUI_PRONUNCIATION_POLICY.policyVersion
      || policy.policyVersion === MIRA_TEXTBOOK_PINYIN_AIEIUI_V4_PRONUNCIATION_POLICY.policyVersion
      || policy.policyVersion === MIRA_TEXTBOOK_PINYIN_AOUIU_PRONUNCIATION_POLICY.policyVersion
      || policy.policyVersion === MIRA_TEXTBOOK_PINYIN_IEUEER_PRONUNCIATION_POLICY.policyVersion
      || policy.policyVersion === MIRA_TEXTBOOK_PINYIN_ANENINUNUN_PRONUNCIATION_POLICY.policyVersion
      || policy.policyVersion === MIRA_TEXTBOOK_PINYIN_ANGENGINGONG_PRONUNCIATION_POLICY.policyVersion
      || policy.policyVersion === MIRA_TEXTBOOK_PINYIN_GARDEN4_PRONUNCIATION_POLICY.policyVersion
    ? wholeTokenParts(text, policy) : Array.from(text).map(character => {
    const symbol = symbols[character];
    if (symbol) return `<phoneme alphabet="py" ph="${symbol.ph}">${symbol.carrier}</phoneme>`;
    // Do not normalize: a visually equivalent spelling would otherwise have a different source identity.
    if (/[\p{Script=Latin}\p{Mark}]/u.test(character)) throw new Error('Unsupported textbook pinyin symbol');
    return XML_ENTITIES[character] ?? character;
  });
  // The registered full-source override never normalizes or matches substrings.
  const exact = 'exactTextSsml' in policy
    && Object.hasOwn(policy.exactTextSsml, text)
    ? (policy.exactTextSsml as Readonly<Record<string, string>>)[text] : undefined;
  const ssml = exact ?? `<speak>${parts.join('')}</speak>`;
  const profile: MiraTextbookPinyinPronunciationProfile = {
    policyVersion: policy.policyVersion,
    policySha256,
    ssmlSha256: sha(ssml),
  };
  const providerRequest = { model: policy.modelId, input: { ...policy.inputParameters, text: ssml } };
  const providerBody = canonicalJson(providerRequest);
  const providerPronunciation: MiraTextbookPinyinProviderPronunciation = {
    ...profile, sourceTextSha256: sha(text), providerBodySha256: sha(providerBody),
    providerId: policy.providerId, modelId: policy.modelId, voiceId: policy.voiceId,
  };
  return { ssml, profile, providerRequest, providerBody, providerPronunciation };
}

export type MiraTextbookPinyinPrepared = ReturnType<typeof prepareMiraTextbookPinyinPronunciation>;

/** Reserve even malformed spellings so an invalid pinyin request cannot fall through to Qwen. */
export function textbookPinyinNamespace(
  input: { subject?: unknown; requestId?: unknown; ttsRequestId?: unknown }, operation: 'tts' | 'asr',
): boolean {
  const reserved = /^(?:tbptts|tbpasr)/;
  const requestId = String(input.requestId || '');
  const ttsRequestId = String(input.ttsRequestId || '');
  if (!reserved.test(requestId) && !(operation === 'asr' && reserved.test(ttsRequestId))) return false;
  if (input.subject !== 'chinese' || !(operation === 'tts' ? /^tbptts1_[a-f0-9]{64}$/ : /^tbpasr1_[a-f0-9]{64}$/).test(requestId)
      || (operation === 'asr' && !/^tbptts1_[a-f0-9]{64}$/.test(ttsRequestId)))
    throw new Error('Invalid textbook pinyin namespace');
  return true;
}

export function assertMiraTextbookPinyinProfile(profile: unknown, expected: MiraTextbookPinyinPronunciationProfile): void {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)
      || canonicalJson(profile) !== canonicalJson(expected)) throw new Error('Invalid textbook pinyin pronunciation profile');
}

export function isMiraTextbookPinyinProviderPronunciation(
  value: unknown, sourceTextSha256: string,
): value is MiraTextbookPinyinProviderPronunciation {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const profile = value as Record<string, unknown>;
  let registered: ReturnType<typeof registeredPolicy>;
  try { registered = registeredPolicy(profile.policyVersion); } catch { return false; }
  const { policy, sha256: policySha256 } = registered;
  return Object.keys(profile).sort().join(',') === [
    'policyVersion', 'policySha256', 'ssmlSha256', 'sourceTextSha256', 'providerBodySha256', 'providerId', 'modelId', 'voiceId',
  ].sort().join(',') && profile.policyVersion === policy.policyVersion
    && profile.policySha256 === policySha256
    && profile.sourceTextSha256 === sourceTextSha256
    && profile.providerId === policy.providerId && profile.modelId === policy.modelId && profile.voiceId === policy.voiceId
    && ['ssmlSha256', 'providerBodySha256', 'sourceTextSha256'].every(key => /^[a-f0-9]{64}$/.test(String(profile[key] || '')));
}
