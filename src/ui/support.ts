export function webglSupport(): boolean {
  try {
    if (typeof WebAssembly !== 'object') return false;
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}
