"use client";
import { useState } from "react";
import { defineWebClientExtension, type WidgetComponentProps } from "@semipress/extension-api";

function Greet({ props }: WidgetComponentProps) {
  const [waves, setWaves] = useState(0);
  return (
    <p className="hello-greet">
      {String(props.greeting)}, {String(props.name)}!{" "}
      <button type="button" onClick={() => setWaves((w) => w + 1)}>
        Wave ({waves})
      </button>
    </p>
  );
}

export default defineWebClientExtension({ widgets: { greet: Greet } });
