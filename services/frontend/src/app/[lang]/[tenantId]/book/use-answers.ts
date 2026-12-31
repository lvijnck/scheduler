import { useCallback, useRef, useState } from "react";

type Answer = string[] | "failed";

/** Asks the server each question (a URL) once, and keeps the answers while the page is open. */
export function useAnswers() {
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const asked = useRef(new Map<string, Promise<void>>());

  const ask = useCallback((url: string) => {
    const earlier = asked.current.get(url);
    if (earlier) return earlier;
    const request = fetch(url)
      .then((response): Promise<Answer> => {
        if (!response.ok) throw new Error(`${url}: ${response.status}`);
        return response.json();
      })
      .catch((error): Answer => {
        console.error(error);
        return "failed";
      })
      .then((answer) => setAnswers((all) => ({ ...all, [url]: answer })));
    asked.current.set(url, request);
    return request;
  }, []);

  /** Forgets what failed, so that it is asked again. */
  const retry = useCallback(() => {
    setAnswers((all) => {
      const good = Object.entries(all).filter(([, a]) => a !== "failed");
      return Object.fromEntries(good);
    });
    asked.current.clear();
  }, []);

  return { answers, ask, retry };
}
