// The site's docs print the regions of this file (docs/public/forms/forms.md),
// so `bun run typecheck` compiles what the page shows.
import type { Box } from "@frondruntime/sorus";
import {
  FormProvider,
  useField,
  useForm,
  useFormContext,
  usePartState,
  useSubmit,
} from "@frondruntime/sorus-form-react";
import { SignUp, send } from "./forms.ts";

// #region react
export const SignUpPage = ({ taken }: { readonly taken: Box<ReadonlySet<string>> }) => {
  // One form while the page is mounted; disposed on unmount.
  const form = useForm(SignUp, { taken });
  const submit = useSubmit(form, send);
  const { isBusy } = usePartState(form);
  return (
    <FormProvider form={form}>
      <form onSubmit={submit}>
        <TextInput name="email" />
        <TextInput name="password" />
        <TextInput name="confirm" />
        <button type="submit" disabled={isBusy}>
          Sign up
        </button>
      </form>
    </FormProvider>
  );
};

const TextInput = ({ name }: { readonly name: "email" | "password" | "confirm" }) => {
  const props = useField(useFormContext(SignUp).fields[name]);
  return (
    <input
      id={props.id}
      name={props.name}
      type={name === "email" ? "email" : "password"}
      value={props.value}
      aria-invalid={props.invalid}
      aria-describedby={props.errorId}
      onChange={(event) => props.onChange(event.target.value)}
      onFocus={props.onFocus}
      onBlur={props.onBlur}
      ref={props.ref}
    />
  );
};
// #endregion
