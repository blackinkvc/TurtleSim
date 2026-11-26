export type Quality = 'high' | 'medium' | 'low';

/** 各画质档位的设备像素比上限。 */
export function dprFor(quality: Quality): [number, number] {
  switch (quality) {
    case 'high':
      return [1, 2];
    case 'medium':
      return [1, 1.5];
    case 'low':
      return [1, 1];
  }
}

export function shadowsFor(quality: Quality): boolean {
  return quality !== 'low';
}

export function antialiasFor(quality: Quality): boolean {
  return quality !== 'low';
}
