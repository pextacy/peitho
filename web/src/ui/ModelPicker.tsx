import { useEffect, useId, useState } from "react";
import { getConfig } from "../api";
import { t } from "../i18n";

/** The models this server offers, and the one picked. */
export function useModels() {
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState("");
  useEffect(() => {
    getConfig().then((c) => {
      setModels(c.models);
      setModel((now) => now || (c.models[0] ?? ""));
    }, () => undefined);
  }, []);
  return { models, model, setModel };
}

/** Hidden when there is nothing to choose. */
export function ModelPicker({ models, model, setModel }: ReturnType<typeof useModels>) {
  const id = useId();
  if (models.length < 2) return null;
  return (
    <div className="extra">
      <label htmlFor={id}>{t("AI model")}</label>
      <select id={id} value={model} onChange={(e) => setModel(e.target.value)}>
        {models.map((m) => <option key={m}>{m}</option>)}
      </select>
    </div>
  );
}
