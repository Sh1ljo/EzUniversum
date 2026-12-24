const retryDelaysMs = [500, 2000];

export function reportLoad(fraction, stage) {
  document.dispatchEvent(new CustomEvent('loadprogress', { detail: { fraction, stage } }));
}

export function createDownloadGroup(stage, from, to) {
  const downloads = [];
  let totalWeight = 0;
  return function track(weight = 1) {
    const download = { weight, share: 0 };
    downloads.push(download);
    totalWeight += weight;
    return (share) => {
      download.share = share;
      const loaded = downloads.reduce((sum, entry) => sum + entry.weight * entry.share, 0);
      reportLoad(from + (to - from) * loaded / totalWeight, stage);
    };
  };
}

async function receive(url, onShare) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + url);
  const expectedBytes = Number(response.headers.get('Content-Length'));
  const reader = response.body.getReader();
  const chunks = [];
  let receivedBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    receivedBytes += value.byteLength;
    onShare(expectedBytes ? Math.min(1, receivedBytes / expectedBytes) : 0);
  }
  onShare(1);
  return new Blob(chunks, { type: response.headers.get('Content-Type') ?? '' });
}

export async function download(url, onShare = () => {}) {
  for (const delay of retryDelaysMs) {
    try {
      return await receive(url, onShare);
    } catch (error) {
      console.warn('Retrying a failed download', error);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  return receive(url, onShare);
}
