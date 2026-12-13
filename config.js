'use strict';
/**
 * Central tunable constants for ChordKhunKrush.
 * Adjust thresholds, timings, themes, and MIDI defaults here without touching logic files.
 */
const CK_CONFIG = {
  DB: {
    NAME: 'chordkhun',
    VERSION: 4,
    STORES: ['song_metadata', 'song_images', 'song_thumbs', 'song_annotations']
  },
  STORAGE_KEY: 'ck_settings',
  PADDLE_OCR: {
    MODULE_URL: './libs/paddleocr/paddleocr.bundle.mjs',
    WORKER_URL: './libs/paddleocr/worker-entry.js',
    WASM_PATHS: './libs/onnxruntime/',
    DETECTION_MODEL_URL: './libs/paddleocr/models/PP-OCRv5_mobile_det_onnx_infer.tar',
    RECOGNITION_MODEL_URL: './libs/paddleocr/models/PP-OCRv5_mobile_rec_onnx_infer.tar'
  },

  UI: {
    TOAST_MS: 2200,
    STRIP_HIDE_MS: 5000,
    THUMB_WIDTH: 240,
    THUMB_QUALITY: 0.7,
    THUMB_ASPECT_MAX: 1.1,
    THUMB_LOAD_CONCURRENCY: 6,
    IO_ROOT_MARGIN: '300px',
    LIB_STRIP_MARGIN: '320px',
    THUMB_CACHE_LIMIT: 240,
    STRIP_SCROLL_DEBOUNCE_MS: 0,
    LONG_PRESS_MS: 500,
    SCROLL_INTERVAL_MS: 30,
    SCROLL_SPEED_SCALE: 0.25,
    FOOT_SCROLL_FACTOR: 0.8
  },

  SWIPE: {
    START_DX: 14,
    RATIO_X: 1.3,
    COMMIT_X: 55,
    COMMIT_RATIO_X: 1.4,
    MAX_MS_X: 550,
    COMMIT_Y: 60,
    COMMIT_RATIO_Y: 1.5,
    MAX_MS_Y: 500,
    DRAG_FACTOR: 0.45,
    START_Y: 10,
    LOCK_Y: 4
  },

  DEFAULT_KEYS: {
    next: 'ArrowRight',
    prev: 'ArrowLeft',
    up: 'ArrowUp',
    down: 'ArrowDown',
    back: 'Escape',
    scroll: '',
    clock: '',
    dpadSelect: '',
    dpadBackspace: ''
  },

  ACTIONS: {
    next: 'หน้าถัดไป',
    prev: 'หน้าก่อนหน้า',
    up: 'เลื่อนขึ้น',
    down: 'เลื่อนลง',
    back: 'กลับคลัง',
    scroll: 'เล่น/หยุดเลื่อนอัตโนมัติ',
    clock: 'เริ่ม/หยุด MIDI Clock',
    dpadSelect: 'เลือกปุ่ม D-Pad',
    dpadBackspace: 'ลบอักขระใน D-Pad'
  },

  THEMES: {
    original: { bg: [255, 255, 255], fg: [0, 0, 0],       label: 'ต้นฉบับ' },
    night:    { bg: [0, 0, 0],       fg: [255, 255, 255], label: 'ดำ/ขาว' },
    sepia:    { bg: [244, 236, 216], fg: [43, 33, 20],    label: 'ถนอมสายตา' }
  },

  INK: {
    DIFF_LOW: 40,   // ต่างน้อยกว่านี้ = พื้น/ลายน้ำจาง/ขอบแถบสี
    DIFF_HIGH: 70,  // ต่างมากกว่านี้ = หมึกเต็ม 100%
    BIN: 0.5        // เกณฑ์ตัดเป็นขาว/ดำ ตอนหากรอบตัวอักษรจริง
  },

  CARD_DETECT: {
    RATIO_MIN: 0.8,
    RATIO_MAX: 4,
    EDGE_DIFF: 60,
    FLAT_MEAN_MIN: 20,
    FLAT_MEAN_MAX: 240,
    FLAT_EDGE_RATIO: 0.02
  },

  OCR: {
    MIN_CONF: 50,
    LOW_RES_H: 7,
    MAX_STROKE_RUN: 1.3,
    MIN_CHORD_RATIO: 0.5,
    PAD_FACTOR: 0.3,
    TALL_MIN_FACTOR: 0.55,
    LINE_SCALE: 2
  },

  OVERLAY: {
    CAP_HEIGHT_RATIO: 0.72,
    DEFAULT_FONT_SIZE: 20,
    FALLBACK_IH_RATIO: 0.75,
    TOKEN_GAP_RATIO: 0.3,
    INK_GAP_FACTOR: 0.6,
    INK_GAP_MIN: 4,
    BOX_PAD: 3,
    HIT_PAD: 10,
    EDIT_STROKE: '#ff3b30',
    MIN_DRAG: 12,
    FS_MIN: 0.5,
    FS_MAX: 2,
    FS_STEP: 0.05,
    CHIPS: [
      ['A', 'B', 'C', 'D', 'E', 'F', 'G', '/'],
      ['#', 'b', 'm', 'maj', 'add', 'dim', 'sus', 'aug'],
      ['2', '4', '5', '6', '7', '9', '11', '13']
    ]
  },

  IMPORT: {
    PDF_RENDER_SCALE: 2,
    PDF_MAX_WIDTH: 1400,
    PDF_MAX_PIXELS: 15000000,
    PDF_PAGE_GAP: 8,
    TEXT_FONT_BASE: 17
  },

  MIDI: {
    DEFAULT_CHANNEL: 1,
    BPM_MIN: 40,
    BPM_MAX: 240,
    BPM_DEFAULT: 120,
    CLOCK_PPQN: 24,
    CLOCK_LOOKAHEAD_MS: 25,
    CLOCK_SCHEDULE_MS: 100
  },

  METRONOME: {
    LOOKAHEAD_MS: 25,
    SCHEDULE_MS: 100,
    CLICK_FREQUENCY: 1200,
    CLICK_DURATION: 0.055,
    CLICK_GAIN: 0.65,
    TAP_RESET_MS: 2000
  },

  FREEHAND: {
    DEFAULT_COLOR: '#ff3b30',
    DEFAULT_WIDTH: 4,
    MIN_WIDTH: 2,
    MAX_WIDTH: 24,
    HIGHLIGHT_ALPHA: 0.28,
    ERASE_SAMPLE_FACTOR: 0.35
  }
};
