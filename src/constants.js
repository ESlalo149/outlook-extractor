'use strict';

export const APP_ID = 'oeml-exporter-panel';
export const CLASS_COLLAPSED = 'oeml-collapsed';
export const DRAG_THRESHOLD_PX = 4;
export const ABORT_MSG = 'Aborted by user.';

export const REQUEST_DELAY_MS = 120;
export const MAX_FILENAME_BYTES = 180;
export const MAX_DIRNAME_BYTES = 80;
export const MAX_FOLDER_DEPTH = 10;

export const BACKOFF_BASE_MS = 50;
export const BACKOFF_CAP_MS = 2000;
export const BACKOFF_JITTER = true;
export const ADAPTIVE_RTT_WINDOW = 10;
