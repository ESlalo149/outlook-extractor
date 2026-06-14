'use strict';

const APP_ID = 'oeml-exporter-panel';
const CLASS_COLLAPSED = 'oeml-collapsed';
const DRAG_THRESHOLD_PX = 4;
const ABORT_MSG = 'Aborted by user.';

const REQUEST_DELAY_MS = 120;
const MAX_FILENAME_BYTES = 180;
const MAX_DIRNAME_BYTES = 80;
const MAX_FOLDER_DEPTH = 10;

const BACKOFF_BASE_MS = 50;
const BACKOFF_CAP_MS = 2000;
const BACKOFF_JITTER = true;
const ADAPTIVE_RTT_WINDOW = 10;
