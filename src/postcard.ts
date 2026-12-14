export interface PostcardMeta {
  title: string;
  subtitle: string;
  author: string;
  dateText: string;
  badgeText: string;
  filename: string;
}

export function buildPostcardMeta(options: {
  title: string;
  subtitle: string;
  author: string;
  badgeCount: number;
  now?: Date;
}): PostcardMeta {
  const date = options.now ?? new Date();
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const safeName = options.title.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '') || 'little-garage';
  return {
    title: options.title,
    subtitle: options.subtitle,
    author: options.author,
    dateText: `${y}-${m}-${d}`,
    badgeText: options.badgeCount > 0 ? `★ 已获 ${options.badgeCount} 枚试车徽章` : '小小车库 · 亲子纪念',
    filename: `小小车库-${safeName}-${y}${m}${d}.png`,
  };
}

/** Composes a warm paper-framed keepsake PNG postcard directly from the WebGL canvas. */
export function downloadPostcard(sourceCanvas: HTMLCanvasElement, meta: PostcardMeta): boolean {
  try {
    const outW = 1280;
    const outH = 880;
    const pad = 36;
    const footerH = 128;
    const photoW = outW - pad * 2;
    const photoH = outH - pad * 2 - footerH;

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    // Warm handmade paper background
    ctx.fillStyle = '#f7f3e8';
    ctx.fillRect(0, 0, outW, outH);
    ctx.strokeStyle = '#dfd9c8';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, outW - 28, outH - 28);

    // Draw WebGL snapshot cover-fitted inside rounded frame
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(pad, pad, photoW, photoH, 22);
    ctx.clip();
    const srcRatio = sourceCanvas.width / Math.max(1, sourceCanvas.height);
    const dstRatio = photoW / photoH;
    let drawW = photoW;
    let drawH = photoH;
    let drawX = pad;
    let drawY = pad;
    if (srcRatio > dstRatio) {
      drawW = photoH * srcRatio;
      drawX = pad - (drawW - photoW) / 2;
    } else {
      drawH = photoW / srcRatio;
      drawY = pad - (drawH - photoH) / 2;
    }
    ctx.drawImage(sourceCanvas, drawX, drawY, drawW, drawH);
    ctx.restore();

    // Postcard caption footer
    const baseY = pad + photoH + 54;
    ctx.fillStyle = '#2d3f2b';
    ctx.font = 'bold 34px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(meta.title, pad + 6, baseY);

    ctx.fillStyle = '#6f7865';
    ctx.font = '500 20px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(meta.subtitle, pad + 6, baseY + 38);

    // Right stamp metadata
    ctx.textAlign = 'right';
    ctx.fillStyle = '#c86c34';
    ctx.font = 'bold 22px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(meta.badgeText, outW - pad - 6, baseY - 2);

    ctx.fillStyle = '#7e8774';
    ctx.font = '500 18px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(`${meta.author} 的小小车库 · ${meta.dateText}`, outW - pad - 6, baseY + 34);

    const url = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = url;
    link.download = meta.filename;
    link.click();
    return true;
  } catch {
    return false;
  }
}
