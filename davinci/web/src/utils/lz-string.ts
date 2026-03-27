// Minimal LZ-String: compressToEncodedURIComponent + decompressFromEncodedURIComponent
// Port of lz-string by Pieroxy (MIT license)

const KEY = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-$';
const KEY_MAP: Record<string, number> = {};
for (let i = 0; i < KEY.length; i++) KEY_MAP[KEY.charAt(i)] = i;

const f = String.fromCharCode;

function _compress(input: string, bitsPerChar: number, getChar: (i: number) => string): string {
  if (input == null) return '';
  const dict: Record<string, number> = {};
  const toCreate: Record<string, boolean> = {};
  let w = '', enlargeIn = 2, dictSize = 3, numBits = 2;
  const data: string[] = [];
  let val = 0, pos = 0;

  for (let ii = 0; ii < input.length; ii++) {
    const c = input.charAt(ii);
    if (!Object.prototype.hasOwnProperty.call(dict, c)) {
      dict[c] = dictSize++;
      toCreate[c] = true;
    }
    const wc = w + c;
    if (Object.prototype.hasOwnProperty.call(dict, wc)) {
      w = wc;
    } else {
      if (Object.prototype.hasOwnProperty.call(toCreate, w)) {
        if (w.charCodeAt(0) < 256) {
          for (let i = 0; i < numBits; i++) {
            val <<= 1;
            if (pos === bitsPerChar - 1) { pos = 0; data.push(getChar(val)); val = 0; } else pos++;
          }
          let value = w.charCodeAt(0);
          for (let i = 0; i < 8; i++) {
            val = (val << 1) | (value & 1);
            if (pos === bitsPerChar - 1) { pos = 0; data.push(getChar(val)); val = 0; } else pos++;
            value >>= 1;
          }
        } else {
          let value = 1;
          for (let i = 0; i < numBits; i++) {
            val = (val << 1) | value;
            if (pos === bitsPerChar - 1) { pos = 0; data.push(getChar(val)); val = 0; } else pos++;
            value = 0;
          }
          value = w.charCodeAt(0);
          for (let i = 0; i < 16; i++) {
            val = (val << 1) | (value & 1);
            if (pos === bitsPerChar - 1) { pos = 0; data.push(getChar(val)); val = 0; } else pos++;
            value >>= 1;
          }
        }
        if (--enlargeIn === 0) { enlargeIn = Math.pow(2, numBits); numBits++; }
        delete toCreate[w];
      } else {
        let value = dict[w]!;
        for (let i = 0; i < numBits; i++) {
          val = (val << 1) | (value & 1);
          if (pos === bitsPerChar - 1) { pos = 0; data.push(getChar(val)); val = 0; } else pos++;
          value >>= 1;
        }
      }
      if (--enlargeIn === 0) { enlargeIn = Math.pow(2, numBits); numBits++; }
      dict[wc] = dictSize++;
      w = c;
    }
  }

  if (w !== '') {
    if (Object.prototype.hasOwnProperty.call(toCreate, w)) {
      if (w.charCodeAt(0) < 256) {
        for (let i = 0; i < numBits; i++) {
          val <<= 1;
          if (pos === bitsPerChar - 1) { pos = 0; data.push(getChar(val)); val = 0; } else pos++;
        }
        let value = w.charCodeAt(0);
        for (let i = 0; i < 8; i++) {
          val = (val << 1) | (value & 1);
          if (pos === bitsPerChar - 1) { pos = 0; data.push(getChar(val)); val = 0; } else pos++;
          value >>= 1;
        }
      } else {
        let value = 1;
        for (let i = 0; i < numBits; i++) {
          val = (val << 1) | value;
          if (pos === bitsPerChar - 1) { pos = 0; data.push(getChar(val)); val = 0; } else pos++;
          value = 0;
        }
        value = w.charCodeAt(0);
        for (let i = 0; i < 16; i++) {
          val = (val << 1) | (value & 1);
          if (pos === bitsPerChar - 1) { pos = 0; data.push(getChar(val)); val = 0; } else pos++;
          value >>= 1;
        }
      }
      if (--enlargeIn === 0) { enlargeIn = Math.pow(2, numBits); numBits++; }
      delete toCreate[w];
    } else {
      let value = dict[w]!;
      for (let i = 0; i < numBits; i++) {
        val = (val << 1) | (value & 1);
        if (pos === bitsPerChar - 1) { pos = 0; data.push(getChar(val)); val = 0; } else pos++;
        value >>= 1;
      }
    }
    if (--enlargeIn === 0) { enlargeIn = Math.pow(2, numBits); numBits++; }
  }

  // end mark
  let value = 2;
  for (let i = 0; i < numBits; i++) {
    val = (val << 1) | (value & 1);
    if (pos === bitsPerChar - 1) { pos = 0; data.push(getChar(val)); val = 0; } else pos++;
    value >>= 1;
  }
  // flush
  // eslint-disable-next-line no-constant-condition
  while (true) {
    val <<= 1;
    if (pos === bitsPerChar - 1) { data.push(getChar(val)); break; }
    pos++;
  }
  return data.join('');
}

function _decompress(length: number, resetValue: number, getNextValue: (i: number) => number): string | null {
  const dictionary: (number | string)[] = [];
  let enlargeIn = 4, dictSize = 4, numBits = 3, entry = '';
  const result: string[] = [];
  let w: string, c: number, bits: number, resb: number, maxpower: number, power: number;
  const data = { val: getNextValue(0), position: resetValue, index: 1 };

  for (let i = 0; i < 3; i++) dictionary[i] = i;

  bits = 0; maxpower = Math.pow(2, 2); power = 1;
  while (power !== maxpower) {
    resb = data.val & data.position;
    data.position >>= 1;
    if (data.position === 0) { data.position = resetValue; data.val = getNextValue(data.index++); }
    bits |= (resb > 0 ? 1 : 0) * power;
    power <<= 1;
  }

  switch (bits) {
    case 0:
      bits = 0; maxpower = Math.pow(2, 8); power = 1;
      while (power !== maxpower) {
        resb = data.val & data.position; data.position >>= 1;
        if (data.position === 0) { data.position = resetValue; data.val = getNextValue(data.index++); }
        bits |= (resb > 0 ? 1 : 0) * power; power <<= 1;
      }
      w = f(bits); break;
    case 1:
      bits = 0; maxpower = Math.pow(2, 16); power = 1;
      while (power !== maxpower) {
        resb = data.val & data.position; data.position >>= 1;
        if (data.position === 0) { data.position = resetValue; data.val = getNextValue(data.index++); }
        bits |= (resb > 0 ? 1 : 0) * power; power <<= 1;
      }
      w = f(bits); break;
    case 2: return '';
    default: return null;
  }

  dictionary[3] = w;
  result.push(w);

  // eslint-disable-next-line no-constant-condition
  while (true) {
    if (data.index > length) return '';

    bits = 0; maxpower = Math.pow(2, numBits); power = 1;
    while (power !== maxpower) {
      resb = data.val & data.position; data.position >>= 1;
      if (data.position === 0) { data.position = resetValue; data.val = getNextValue(data.index++); }
      bits |= (resb > 0 ? 1 : 0) * power; power <<= 1;
    }
    c = bits;

    switch (c) {
      case 0:
        bits = 0; maxpower = Math.pow(2, 8); power = 1;
        while (power !== maxpower) {
          resb = data.val & data.position; data.position >>= 1;
          if (data.position === 0) { data.position = resetValue; data.val = getNextValue(data.index++); }
          bits |= (resb > 0 ? 1 : 0) * power; power <<= 1;
        }
        dictionary[dictSize++] = f(bits);
        c = dictSize - 1;
        enlargeIn--;
        break;
      case 1:
        bits = 0; maxpower = Math.pow(2, 16); power = 1;
        while (power !== maxpower) {
          resb = data.val & data.position; data.position >>= 1;
          if (data.position === 0) { data.position = resetValue; data.val = getNextValue(data.index++); }
          bits |= (resb > 0 ? 1 : 0) * power; power <<= 1;
        }
        dictionary[dictSize++] = f(bits);
        c = dictSize - 1;
        enlargeIn--;
        break;
      case 2: return result.join('');
    }

    if (enlargeIn === 0) { enlargeIn = Math.pow(2, numBits); numBits++; }

    if (dictionary[c]) {
      entry = dictionary[c] as string;
    } else {
      if (c === dictSize) entry = w + w.charAt(0);
      else return null;
    }

    result.push(entry);
    dictionary[dictSize++] = w + entry.charAt(0);
    enlargeIn--;
    w = entry;
    if (enlargeIn === 0) { enlargeIn = Math.pow(2, numBits); numBits++; }
  }
}

export function compressToEncodedURIComponent(input: string | null): string {
  if (input == null) return '';
  return _compress(input, 6, (i) => KEY.charAt(i));
}

export function decompressFromEncodedURIComponent(input: string | null): string | null {
  if (input == null || input === '') return '';
  input = input.replace(/ /g, '+');
  return _decompress(input.length, 32, (index) => KEY_MAP[input!.charAt(index)]!);
}
