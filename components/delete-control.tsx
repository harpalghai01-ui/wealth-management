"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import type { ActionResult } from "@/app/actions";

function ConfirmButton({ children }: { children: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="gw-danger" type="submit" disabled={pending}>
      {pending ? "Deleting…" : children}
    </button>
  );
}

export function DeleteControl({
  action,
  label,
  confirm,
  fields,
}: {
  action: (state: ActionResult, formData: FormData) => Promise<ActionResult>;
  label: string;
  confirm: string;
  fields: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(action, { error: "" });
  if (!open) {
    return (
      <button type="button" className="gw-text-button gw-negative" onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  }
  return (
    <form className="gw-delete-form" action={formAction}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <span>{confirm}</span>
      <ConfirmButton>Delete</ConfirmButton>
      <button type="button" onClick={() => setOpen(false)}>
        Cancel
      </button>
      {state.error ? <span className="gw-error">{state.error}</span> : null}
    </form>
  );
}
