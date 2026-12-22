import { pickDirectory } from '../../picker.mjs';
import { httpError, readJson, sendJson } from '../http.mjs';

export async function pickDirectoryRoute(req, res, { atlas }) {
  const body = await readJson(req);
  if (atlas.pickerOpen) {
    throw httpError('系统文件夹选择器已打开，请先完成选择或取消', 409);
  }
  atlas.pickerOpen = true;
  try {
    const initialDir = typeof body.initialDir === 'string' ? body.initialDir.trim() : '';
    const picked = await pickDirectory({ initialDir });
    sendJson(res, 200, { ok: true, ...picked });
  } finally {
    atlas.pickerOpen = false;
  }
}
