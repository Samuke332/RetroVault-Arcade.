// Pure-JavaScript IPS and BPS ROM patcher for client-side ROM hacks

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function computeCrc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function readUint32LE(bytes, offset) {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

export function applyIpsPatch(sourceBytes, patchBytes) {
  if (
    patchBytes.length < 8 ||
    patchBytes[0] !== 0x50 || // P
    patchBytes[1] !== 0x41 || // A
    patchBytes[2] !== 0x54 || // T
    patchBytes[3] !== 0x43 || // C
    patchBytes[4] !== 0x48 // H
  ) {
    throw new Error('Invalid IPS header (expected PATCH).');
  }

  let outSize = sourceBytes.length;
  const records = [];
  let pos = 5;

  while (pos + 3 <= patchBytes.length) {
    const offset = (patchBytes[pos] << 16) | (patchBytes[pos + 1] << 8) | patchBytes[pos + 2];
    pos += 3;
    if (offset === 0x454f46) {
      // Optional 3-byte truncation length after EOF
      if (pos + 3 <= patchBytes.length) {
        outSize = (patchBytes[pos] << 16) | (patchBytes[pos + 1] << 8) | patchBytes[pos + 2];
      }
      break;
    }
    if (pos + 2 > patchBytes.length) {
      throw new Error('Unexpected end of IPS patch.');
    }
    const size = (patchBytes[pos] << 8) | patchBytes[pos + 1];
    pos += 2;
    if (size === 0) {
      if (pos + 3 > patchBytes.length) {
        throw new Error('Unexpected end of IPS RLE record.');
      }
      const rleSize = (patchBytes[pos] << 8) | patchBytes[pos + 1];
      const value = patchBytes[pos + 2];
      pos += 3;
      if (offset + rleSize > outSize) outSize = offset + rleSize;
      records.push({ rle: true, offset, rleSize, value });
    } else {
      if (pos + size > patchBytes.length) {
        throw new Error('Unexpected end of IPS record data.');
      }
      const data = patchBytes.subarray(pos, pos + size);
      pos += size;
      if (offset + size > outSize) outSize = offset + size;
      records.push({ rle: false, offset, data });
    }
  }

  const output = new Uint8Array(outSize);
  output.set(sourceBytes.subarray(0, Math.min(sourceBytes.length, outSize)));

  for (const rec of records) {
    if (rec.rle) {
      output.fill(rec.value, rec.offset, rec.offset + rec.rleSize);
    } else {
      output.set(rec.data, rec.offset);
    }
  }

  return {
    patchedBytes: output,
    format: 'IPS',
    sourceMatched: true,
    targetValid: true,
    warning: '',
  };
}

export function applyBpsPatch(sourceBytes, patchBytes) {
  if (
    patchBytes.length < 16 ||
    patchBytes[0] !== 0x42 || // B
    patchBytes[1] !== 0x50 || // P
    patchBytes[2] !== 0x53 || // S
    patchBytes[3] !== 0x31 // 1
  ) {
    throw new Error('Invalid BPS header (expected BPS1).');
  }

  let pos = 4;
  const endActions = patchBytes.length - 12;

  function readVli() {
    let data = 0;
    let shift = 1;
    while (pos < endActions) {
      const x = patchBytes[pos++];
      data += (x & 0x7f) * shift;
      if (x & 0x80) return data;
      shift *= 128;
      data += shift;
    }
    throw new Error('Corrupt variable-length integer in BPS patch.');
  }

  const sourceSize = readVli();
  const targetSize = readVli();
  const metadataSize = readVli();
  pos += metadataSize;

  const expectedSourceCrc = readUint32LE(patchBytes, patchBytes.length - 12);
  const expectedTargetCrc = readUint32LE(patchBytes, patchBytes.length - 8);
  const actualSourceCrc = computeCrc32(sourceBytes);
  const sourceMatched =
    sourceBytes.length === sourceSize && actualSourceCrc === expectedSourceCrc;

  const target = new Uint8Array(targetSize);
  let outputOffset = 0;
  let sourceRelOffset = 0;
  let targetRelOffset = 0;

  while (pos < endActions) {
    const val = readVli();
    const action = val & 3;
    const length = Math.floor(val / 4) + 1;

    if (action === 0) {
      // SourceRead
      for (let i = 0; i < length; i += 1) {
        target[outputOffset] = outputOffset < sourceBytes.length ? sourceBytes[outputOffset] : 0;
        outputOffset += 1;
      }
    } else if (action === 1) {
      // TargetRead
      target.set(patchBytes.subarray(pos, pos + length), outputOffset);
      pos += length;
      outputOffset += length;
    } else if (action === 2) {
      // SourceCopy
      const delta = readVli();
      const signed = delta & 1 ? -Math.floor(delta / 2) : Math.floor(delta / 2);
      sourceRelOffset += signed;
      for (let i = 0; i < length; i += 1) {
        target[outputOffset++] =
          sourceRelOffset >= 0 && sourceRelOffset < sourceBytes.length
            ? sourceBytes[sourceRelOffset]
            : 0;
        sourceRelOffset += 1;
      }
    } else {
      // TargetCopy
      const delta = readVli();
      const signed = delta & 1 ? -Math.floor(delta / 2) : Math.floor(delta / 2);
      targetRelOffset += signed;
      for (let i = 0; i < length; i += 1) {
        target[outputOffset++] = target[targetRelOffset++];
      }
    }
  }

  const actualTargetCrc = computeCrc32(target);
  const targetValid = actualTargetCrc === expectedTargetCrc;
  let warning = '';
  if (!sourceMatched || !targetValid) {
    warning =
      'Base ROM CRC32 did not match the exact expected revision; if the game fails to boot, try the matching region/revision (e.g., USA Rev 0 vs Rev 1).';
  }

  return {
    patchedBytes: target,
    format: 'BPS',
    sourceMatched,
    targetValid,
    warning,
  };
}

export function applyRomPatch(sourceBuffer, patchBuffer) {
  const sourceBytes = new Uint8Array(sourceBuffer);
  const patchBytes = new Uint8Array(patchBuffer);

  if (
    patchBytes.length >= 4 &&
    patchBytes[0] === 0x42 &&
    patchBytes[1] === 0x50 &&
    patchBytes[2] === 0x53 &&
    patchBytes[3] === 0x31
  ) {
    return applyBpsPatch(sourceBytes, patchBytes);
  }

  if (
    patchBytes.length >= 5 &&
    patchBytes[0] === 0x50 &&
    patchBytes[1] === 0x41 &&
    patchBytes[2] === 0x54 &&
    patchBytes[3] === 0x43 &&
    patchBytes[4] === 0x48
  ) {
    return applyIpsPatch(sourceBytes, patchBytes);
  }

  throw new Error('Unsupported patch format. Please provide an .ips or .bps patch file.');
}
