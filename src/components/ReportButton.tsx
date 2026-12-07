import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Flag, Send } from "lucide-react";
import { REPORT_CATEGORIES, type ReportCategory } from "../../shared/operator";
import { api, json, useAuth, useI18n, useToast } from "../lib";
import { Field, FormError, Modal } from "./ui";

export type ReportTarget = {
  targetType: "listing" | "user";
  targetId: string;
  targetLabel: string;
  ownerId: string;
};

export function ReportButton({
  targetType,
  targetId,
  targetLabel,
  ownerId,
  onReport,
}: {
  targetType: "listing" | "user";
  targetId: string;
  targetLabel: string;
  ownerId: string;
  onReport: (target: ReportTarget) => void;
}) {
  const { user } = useAuth();
  const { t } = useI18n();
  if (user?.id === ownerId || user?.isOperator) return null;
  return (
    <>
      <button
        className="report-button"
        onClick={() => onReport({ targetType, targetId, targetLabel, ownerId })}
      >
        <Flag size={14} />
        {targetType === "listing" ? t.report.listing : t.report.user}
      </button>
    </>
  );
}
export function ReportModal({
  targetType,
  targetId,
  targetLabel,
  onClose,
}: {
  targetType: "listing" | "user";
  targetId: string;
  targetLabel: string;
  onClose: () => void;
}) {
  const toast = useToast();
  const { t } = useI18n();
  const r = t.report;
  const [category, setCategory] = useState<ReportCategory>("other");
  const [description, setDescription] = useState("");
  const mutation = useMutation({
    mutationFn: () =>
      api("/reports", {
        method: "POST",
        body: json({ targetType, targetId, category, description }),
      }),
    onSuccess: () => {
      onClose();
      toast(r.sent, "success");
    },
  });
  return (
    <Modal
      title={r.title}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
    >
      <p className="operator-modal-target">{targetLabel}</p>
      <p className="modal-description">
        {r.intro}
      </p>
      <form
        className="form-stack"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate();
        }}
      >
        <Field label={r.reason}>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ReportCategory)}
          >
            {(Object.keys(REPORT_CATEGORIES) as ReportCategory[]).map((key) => (
              <option key={key} value={key}>
                {t.reportCategory[key]}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={r.what}
          hint={r.hint}
        >
          <textarea
            aria-label={r.what}
            required
            minLength={10}
            maxLength={2000}
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            autoFocus
          />
        </Field>
        <FormError message={mutation.error?.message} />
        <button className="button primary full" disabled={mutation.isPending}>
          {mutation.isPending ? r.sending : r.send}
          <Send size={16} />
        </button>
      </form>
    </Modal>
  );
}
