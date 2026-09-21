const fs = require('fs');

// diskStorage has no buffer in fileFilter, so verify magic bytes post-write.
const sniff = (filePath) => {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(8);
    fs.readSync(fd, buf, 0, 8, 0);
    return buf;
  } finally {
    fs.closeSync(fd);
  }
};

const matches = (buf, ext) => {
  const head4 = buf.slice(0, 4);
  if (ext === '.pdf') return buf.slice(0, 5).toString() === '%PDF-';
  if (ext === '.png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (ext === '.jpg' || ext === '.jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (ext === '.docx' || ext === '.xlsx') return head4[0] === 0x50 && head4[1] === 0x4b && head4[2] === 0x03 && head4[3] === 0x04;
  if (ext === '.doc' || ext === '.xls') {
    const ole = buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;
    const zip = head4[0] === 0x50 && head4[1] === 0x4b;
    return ole || zip; // tolerate misnamed modern Office as legacy ext
  }
  return false;
};

const path = require('path');

const scanUploads = (req, res, next) => {
  const files = req.files || [];
  for (const f of files) {
    try {
      const ext = path.extname(f.originalname || f.filename || '').toLowerCase();
      const buf = sniff(f.path);
      if (!matches(buf, ext)) {
        try { fs.unlinkSync(f.path); } catch (e) {}
        return res.status(400).json({ success: false, error: `File "${f.originalname}" content does not match its extension.` });
      }
    } catch (e) {
      try { if (f.path && fs.existsSync(f.path)) fs.unlinkSync(f.path); } catch (_) {}
      return res.status(400).json({ success: false, error: 'Could not validate uploaded file.' });
    }
  }
  next();
};

module.exports = scanUploads;
