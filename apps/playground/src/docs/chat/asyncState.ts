// The signed-in user's profile, loaded once per observation
// (docs/public/guides/async-state.md).
import { Computed, Source } from "@frondruntime/pinna";
import { app } from "./realm.ts";

const profileUrl = "https://example.com/me";

const toProfile = (body: unknown): Profile => {
  if (typeof body === "object" && body !== null) {
    const { id, name } = body as Readonly<Record<string, unknown>>;
    if (typeof id === "string" && typeof name === "string") {
      return { id, name };
    }
  }
  throw new TypeError("profile: the body is not a profile");
};

// #region promise
// The application's own status type: Pinna ships none.
interface Profile {
  readonly id: string;
  readonly name: string;
}

type ProfileLoad =
  | { readonly state: "loading" }
  | { readonly state: "loaded"; readonly profile: Profile }
  | { readonly state: "failed"; readonly error: unknown };

// The request runs while something observes $profile, and its signal aborts
// when the last observer leaves. The failure is mapped into the value, so
// the screen shows it; a rejection left unmapped goes to the realm's onError.
const $profile = Computed.fromPromise<ProfileLoad>(
  app,
  (signal) =>
    fetch(profileUrl, { signal })
      .then((response) => {
        if (!response.ok) throw new Error(`profile: the server answered ${response.status}`);
        return response.json();
      })
      .then((body): ProfileLoad => ({ state: "loaded", profile: toProfile(body) }))
      // After the parse, so a body that is not a profile fails too.
      .catch((error: unknown): ProfileLoad => ({ state: "failed", error })),
  { state: "loading" },
  { name: "profile" },
);

// The composer's placeholder, empty until the profile arrives.
const $placeholder = Computed.make(
  app,
  (read) => {
    const load = read($profile);
    return load.state === "loaded" ? `Message as ${load.profile.name}` : "";
  },
  { name: "placeholder" },
);
// #endregion

// #region hold
// Keeps the profile across rooms, as a store that loads once in its
// constructor does: until the release runs, $profile stays observed and
// keeps its answer.
const holdProfile = () => Source.observe($profile);

// #endregion

export { $placeholder, $profile, holdProfile, type ProfileLoad };
