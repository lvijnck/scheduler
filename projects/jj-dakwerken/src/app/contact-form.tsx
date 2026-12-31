"use client";

import { useState } from "react";
import { Cta } from "@/components/cta";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

const WORK = [
  "Hellend dak",
  "Plat dak",
  "Gevelbekleding",
  "Lood, koper of zink",
  "Koepel of dakraam",
  "Dakisolatie",
  "Bijgebouw",
];

// shortcut: nothing is sent, the form only confirms. Send it to JJ before launch.
export function ContactForm() {
  const [error, setError] = useState(false);
  const [sentName, setSentName] = useState("");

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name)).trim();
    const reachable = value("naam") && (value("tel") || value("mail"));
    setError(!reachable);
    if (reachable) setSentName(value("naam"));
  }

  if (sentName) {
    return (
      // The form had the focus and is gone, so move it here; screen readers then read the message.
      <div
        ref={(element) => element?.focus()}
        tabIndex={-1}
        className="outline-none"
      >
        <h3 className="text-2xl">Bedankt, {sentName}</h3>
        <p className="mt-3 mb-6 text-muted-foreground">
          We nemen contact met u op om een plaatsbezoek af te spreken. Dit is
          een concept: er is niets echt verstuurd.
        </p>
        <Button
          variant="outline"
          className="h-11 px-5"
          onClick={() => setSentName("")}
        >
          Terug naar het formulier
        </Button>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={submit} onChange={() => setError(false)}>
      <FieldGroup>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="naam">Naam en voornaam</FieldLabel>
            <Input id="naam" name="naam" autoComplete="name" className="h-11" />
          </Field>
          <Field>
            <FieldLabel htmlFor="tel">Telefoon</FieldLabel>
            <Input
              id="tel"
              name="tel"
              type="tel"
              autoComplete="tel"
              className="h-11"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="mail">E-mail</FieldLabel>
            <Input
              id="mail"
              name="mail"
              type="email"
              autoComplete="email"
              className="h-11"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="soort">Soort werk</FieldLabel>
            <NativeSelect
              id="soort"
              name="soort"
              className="[&>select]:h-11 [&>select]:text-base md:[&>select]:text-sm"
            >
              {WORK.map((work) => (
                <NativeSelectOption key={work}>{work}</NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="bericht">Uw bericht</FieldLabel>
          <Textarea id="bericht" name="bericht" className="min-h-28" />
        </Field>
        {error && (
          <FieldError>
            Vul uw naam in en een telefoonnummer of e-mailadres, dan kunnen we u
            bereiken.
          </FieldError>
        )}
        <Cta type="submit">Verstuur aanvraag</Cta>
      </FieldGroup>
    </form>
  );
}
