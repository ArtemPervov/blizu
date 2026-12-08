import { useState } from "react";
import type { User } from "../../shared/types";

export function UserAvatar({ user }: { user: Pick<User, "name" | "avatarUrl"> }) {
  const [unavailable, setUnavailable] = useState<string>();
  const url = user.avatarUrl;
  return (
    <span className="user-avatar" aria-hidden="true">
      {url && unavailable !== url ? (
        <img src={url} alt="" decoding="async" referrerPolicy="no-referrer" onError={() => setUnavailable(url)} />
      ) : (Array.from(user.name.trim())[0]?.toLocaleUpperCase() ?? "·")}
    </span>
  );
}
