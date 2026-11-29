/// <reference types="bun" />
// Backs the claims docs/public/guides/async-state.md makes about the samples in `asyncState.ts`.
import { afterEach, expect, test } from "bun:test";
import { Source } from "@frondruntime/pinna";
import { $placeholder, $profile, holdProfile } from "./asyncState.ts";

const original = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = original;
});

// Each call waits for the test to answer it, and rejects once aborted.
const fakeFetch = () => {
  const calls: Array<{ signal: AbortSignal; answer: (body: unknown) => void }> = [];
  globalThis.fetch = ((_url: string, init?: RequestInit) =>
    new Promise((resolve, reject) => {
      const signal = init?.signal ?? new AbortController().signal;
      signal.addEventListener("abort", () => reject(new Error("aborted")));
      calls.push({ signal, answer: (body) => resolve(Response.json(body)) });
    })) as typeof fetch;
  return calls;
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("the request starts with the first observer and aborts when the last one leaves", async () => {
  const calls = fakeFetch();
  expect(calls.length).toBe(0);
  const release = Source.observe($placeholder);
  expect(calls.length).toBe(1);
  expect(Source.peek($profile).state).toBe("loading");
  release();
  expect(calls[0]?.signal.aborted).toBe(true);
  expect(Source.peek($profile).state).toBe("loading");

  const again = holdProfile();
  expect(calls.length).toBe(2);
  calls[1]?.answer({ id: "u1", name: "Ana" });
  await settle();
  expect(Source.peek($placeholder)).toBe("Message as Ana");
  again();
  // Unobserved, it is back to the initial value.
  expect(Source.peek($profile).state).toBe("loading");
});

test("a body that is not a profile ends in failed", async () => {
  const calls = fakeFetch();
  const release = holdProfile();
  calls[0]?.answer({ not: "a profile" });
  await settle();
  expect(Source.peek($profile).state).toBe("failed");
  release();
});
