import { useUiText } from "../lib";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Flag, Send } from "lucide-react";
import { REPORT_CATEGORIES, type ReportCategory } from "../../shared/operator";
import { api, json, useAuth, useToast } from "../lib";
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
  const tr = useUiText();
  const { user } = useAuth();
  if (user?.id === ownerId || user?.isOperator) return null;
  return (
    <>
      <button
        className="report-button"
        onClick={() => onReport({ targetType, targetId, targetLabel, ownerId })}
      >
        <Flag size={14} />
        {targetType === "listing"
          ? tr("ui.reportListing")
          : tr("ui.reportProvider")}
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
  const tr = useUiText();
  const toast = useToast();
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
      toast(
        tr("ui.reportSentYouLlReceiveANotification"),
        "success",
      );
    },
  });
  return (
    <Modal
      title={tr("ui.reportAProblem")}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
    >
      <p className="operator-modal-target">{targetLabel}</p>
      <p className="modal-description">
        {tr(
          "ui.theBlizuTeamWillReviewYourReport",
        )}
      </p>
      <form
        className="form-stack"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate();
        }}
      >
        <Field label={tr("ui.reasonForReport")}>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ReportCategory)}
          >
            {Object.entries(REPORT_CATEGORIES).map(([key, label]) => (
              <option key={key} value={key}>
                {tr(label)}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={tr("ui.whatHappened")}
          hint={tr(
            "ui.atLeastCharactersIncludeFactsThatWill",
          )}
        >
          <textarea
            aria-label={tr("ui.whatHappened")}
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
          {mutation.isPending ? tr("ui.sending") : tr("ui.sendReport")}
          <Send size={16} />
        </button>
      </form>
    </Modal>
  );
}
