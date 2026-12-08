import { useState } from "react";
import type { User } from "../../shared/types";

export function UserAvatar({ user }: { user: Pick<User, "name" | "avatarUrl"> }) {
  const [loaded, setLoaded] = useState<string>();
  const url = user.avatarUrl;
  const ready = !!url && loaded === url;
  const initials = user.name.trim().split(/\s+/).slice(0, 2)
    .map((word) => Array.from(word)[0]?.toLocaleUpperCase() ?? "").join("");
  return (
    <span className="user-avatar" aria-hidden="true">
      <span className={ready ? "user-avatar-initials is-hidden" : "user-avatar-initials"}>{initials || "·"}</span>
      {url && <img key={url} src={url} alt="" decoding="async" className={ready ? "is-ready" : undefined}
        onLoad={() => setLoaded(url)} onError={() => setLoaded(undefined)} />}
    </span>
  );
}
