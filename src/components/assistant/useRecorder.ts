import { useCallback, useEffect, useRef, useState } from "react";

const MAX_SECONDS = 120;
const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];

export type RecorderState = "idle" | "recording" | "busy";

/**
 * Records a spoken message with the device microphone. The recording is handed to `onAudio`
 * when the person stops; nothing is kept in the browser afterwards.
 */
export function useRecorder(
  onAudio: (audio: File) => Promise<void>,
  onProblem: (text: string) => void,
) {
  const [state, setState] = useState<RecorderState>("idle");
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | null>(null);
  const handlers = useRef({ onAudio, onProblem });
  handlers.current = { onAudio, onProblem };

  const stopTimer = () => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
  };

  const stop = useCallback(() => {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }, []);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      handlers.current.onProblem("Este navegador não grava áudio. Digite a mensagem.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      handlers.current.onProblem(
        "Não foi possível usar o microfone. Permita o acesso no navegador ou digite a mensagem.",
      );
      return;
    }
    const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    const media = new MediaRecorder(stream, mimeType ? { mimeType } : {});
    const chunks: Blob[] = [];
    media.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    media.onstop = () => {
      stopTimer();
      stream.getTracks().forEach((track) => track.stop());
      recorder.current = null;
      const type = (media.mimeType || mimeType || "audio/webm").split(";")[0] ?? "audio/webm";
      const extension = type.includes("mp4") ? "mp4" : type.includes("ogg") ? "ogg" : "webm";
      const audio = new File(chunks, `mensagem.${extension}`, { type });
      setState("busy");
      void handlers.current.onAudio(audio).finally(() => setState("idle"));
    };
    recorder.current = media;
    setSeconds(0);
    setState("recording");
    media.start();
    timer.current = window.setInterval(() => {
      setSeconds((value) => {
        if (value + 1 >= MAX_SECONDS) stop();
        return value + 1;
      });
    }, 1000);
  }, [stop]);

  // Leaving the screen releases the microphone without sending anything.
  useEffect(
    () => () => {
      stopTimer();
      const media = recorder.current;
      if (media) {
        media.onstop = null;
        media.stream.getTracks().forEach((track) => track.stop());
        if (media.state === "recording") media.stop();
      }
    },
    [],
  );

  return { state, seconds, start, stop };
}
