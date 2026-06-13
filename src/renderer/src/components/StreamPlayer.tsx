import Hls from "hls.js";
import { useEffect } from "react";

type Props = {
  id: number
}

export default ({ id }: Props): React.JSX.Element => {

  useEffect(() => {
    const videoElement = document.getElementById('stream-player') as HTMLVideoElement | null;
    if (!videoElement) {
      throw new Error('Element .stream-player not found');
    }

    const url = new URL(`https://freedom4all.pro:443/live/REDACTED-USERNAME/REDACTED-PASSWORD/${id}.m3u8`);
    if (Hls.isSupported()) {
      var hls = new Hls();
      hls.loadSource(url.href);
      hls.attachMedia(videoElement);
    }
    // HLS.js is not supported on platforms that do not have Media Source
    // Extensions (MSE) enabled.
    //
    // When the browser has built-in HLS support (check using `canPlayType`),
    // we can provide an HLS manifest (i.e. .m3u8 URL) directly to the video
    // element through the `src` property. This is using the built-in support
    // of the plain video element, without using HLS.js.
    else if (videoElement.canPlayType('application/vnd.apple.mpegurl')) {
      videoElement.src = url.href;
    }

    return () => {
      hls.destroy();
    }
  }, [])

  return (
    <video id="stream-player" controls autoPlay width='800px' height='600px' />
  );
}