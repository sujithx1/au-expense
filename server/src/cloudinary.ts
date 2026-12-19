import { v2 as cloudinary } from 'cloudinary';
import { query } from './db.ts';

// CLOUDINARY_URL looks like cloudinary://API_KEY:API_SECRET@CLOUD_NAME
// (Cloudinary dashboard → API Keys → "API environment variable"). The SDK reads it automatically.
if (!process.env.CLOUDINARY_URL) {
  console.error('CLOUDINARY_URL is not set. Copy it from the Cloudinary dashboard into server/.env.');
  process.exit(1);
}
cloudinary.config({ secure: true });
const { cloud_name: CLOUD_NAME, api_key: API_KEY, api_secret: API_SECRET } = cloudinary.config();
if (!CLOUD_NAME || !API_KEY || !API_SECRET) {
  console.error('CLOUDINARY_URL must look like cloudinary://API_KEY:API_SECRET@CLOUD_NAME');
  process.exit(1);
}

const FOLDER = process.env.CLOUDINARY_FOLDER || 'ride-expenses';
// Screenshots are private ("authenticated"): they open only through signed links from this API
const TYPE = 'authenticated';
const userFolder = (userId: number) => `${FOLDER}/${userId}`;

// What the browser needs to upload one image straight to Cloudinary.
// The signature locks the folder and type, so uploads land only in this user's private folder.
export function signUpload(userId: number) {
  const timestamp = Math.round(Date.now() / 1000);
  const folder = userFolder(userId);
  const signature = cloudinary.utils.api_sign_request({ folder, timestamp, type: TYPE }, API_SECRET!);
  return { cloudName: CLOUD_NAME!, apiKey: API_KEY!, folder, type: TYPE, timestamp, signature };
}

// The browser sends back public_id, version and signature from Cloudinary's upload response.
// Check that Cloudinary really made it, and that it sits in this user's folder.
export function isGenuineUpload(userId: number, upload: { publicId: string; version: number; signature: string }) {
  if (!upload.publicId.startsWith(`${userFolder(userId)}/`)) return false;
  const expected = cloudinary.utils.api_sign_request({ public_id: upload.publicId, version: upload.version }, API_SECRET!);
  return expected === upload.signature;
}

const signedUrl = (publicId: string, transformation: object) =>
  cloudinary.url(publicId, { type: TYPE, sign_url: true, secure: true, format: 'jpg', transformation: [transformation] });

export const screenshotUrl = (publicId: string) => signedUrl(publicId, { quality: 'auto' });
export const thumbUrl = (publicId: string) => signedUrl(publicId, { width: 96, height: 96, crop: 'fill', quality: 'auto' });

// Best effort: a failed delete only leaves an unused image behind
export async function deleteScreenshot(publicId: string | null | undefined) {
  if (!publicId) return;
  try {
    await cloudinary.uploader.destroy(publicId, { type: TYPE, resource_type: 'image', invalidate: true });
  } catch (err) {
    console.error(`Could not delete Cloudinary image ${publicId}:`, err);
  }
}

// One-time move: screenshots saved in the database by older versions go to Cloudinary
export async function moveDbScreenshotsToCloudinary() {
  const { rows } = await query<{ id: number; user_id: number; screenshot: Buffer }>(
    'SELECT id, user_id, screenshot FROM rides WHERE screenshot IS NOT NULL AND screenshot_id IS NULL'
  );
  let moved = 0;
  for (const r of rows) {
    const mime = r.screenshot[0] === 0x89 ? 'image/png' : r.screenshot[0] === 0x52 ? 'image/webp' : 'image/jpeg';
    try {
      const res = await cloudinary.uploader.upload(`data:${mime};base64,${r.screenshot.toString('base64')}`, {
        folder: userFolder(r.user_id),
        type: TYPE,
        resource_type: 'image',
      });
      await query('UPDATE rides SET screenshot_id = $1, screenshot = NULL WHERE id = $2', [res.public_id, r.id]);
      moved++;
    } catch (err) {
      console.error(`Could not move screenshot of ride ${r.id} to Cloudinary:`, err);
    }
  }
  if (moved) console.log(`Moved ${moved} screenshot(s) from the database to Cloudinary`);
  if (moved < rows.length) console.error(`${rows.length - moved} screenshot(s) are still in the database; will retry on next start`);
}
