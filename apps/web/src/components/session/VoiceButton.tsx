/**
 * Voice dictation for the composer (spec §8.12). Browser-only: it uses the Web Speech
 * API, so the button is hidden entirely when the browser has no `SpeechRecognition`
 * (Firefox, most privacy modes) — nothing is ever sent to loose.ai to transcribe.
 */
import { Mic } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';

interface SpeechResultList {
  length: number;
  item: (i: number) => { 0: { transcript: string }; isFinal: boolean };
  [index: number]: { 0: { transcript: string }; isFinal: boolean };
}
interface SpeechEvent {
  resultIndex: number;
  results: SpeechResultList;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: SpeechEvent) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

/** The browser's SpeechRecognition constructor, or null when unsupported. */
export function speechRecognitionCtor(): SpeechRecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function VoiceButton({
  disabled,
  onTranscript,
}: {
  disabled: boolean;
  /** Final transcript of one utterance, to append to the message. */
  onTranscript: (text: string) => void;
}) {
  const { t } = useTranslation();
  const [supported] = useState(() => speechRecognitionCtor() !== null);
  const [listening, setListening] = useState(false);
  const recognition = useRef<SpeechRecognitionLike | null>(null);

  useEffect(
    () => () => {
      recognition.current?.abort();
      recognition.current = null;
    },
    [],
  );

  if (!supported) return null;

  const stop = () => {
    recognition.current?.stop();
    recognition.current = null;
    setListening(false);
  };

  const start = () => {
    const Ctor = speechRecognitionCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = navigator.language || 'en-US';
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (e) => {
      let text = '';
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        const result = e.results[i];
        if (result?.isFinal) text += result[0].transcript;
      }
      if (text.trim()) onTranscript(text.trim());
    };
    rec.onend = () => {
      recognition.current = null;
      setListening(false);
    };
    rec.onerror = () => {
      recognition.current = null;
      setListening(false);
    };
    recognition.current = rec;
    setListening(true);
    rec.start();
  };

  return (
    <Button
      type="button"
      size="sm"
      variant={listening ? 'secondary' : 'outline'}
      aria-pressed={listening}
      disabled={disabled}
      data-testid="voice-button"
      title={t('session.voice.hint')}
      onClick={() => (listening ? stop() : start())}
    >
      <Mic aria-hidden="true" />
      {listening ? t('session.voice.stop') : t('session.voice.start')}
    </Button>
  );
}
