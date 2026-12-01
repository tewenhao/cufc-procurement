"use client";

import { useOptimistic, useTransition } from "react";
import { setFavourite } from "./actions";

export function FavouriteButton({
  id,
  name,
  favourite,
  canEdit,
}: {
  id: string;
  name: string;
  favourite: boolean;
  canEdit: boolean;
}) {
  const [optimistic, setOptimistic] = useOptimistic(favourite);
  const [pending, startTransition] = useTransition();

  const label = optimistic ? `Unstar ${name}` : `Star ${name}`;
  const star = (
    <span className={optimistic ? "text-amber-500" : "text-neutral-300"} aria-hidden>
      {optimistic ? "★" : "☆"}
    </span>
  );

  if (!canEdit) {
    return optimistic ? (
      <span className="text-xl" title="Club favourite">
        {star}
      </span>
    ) : null;
  }

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={optimistic}
      title={label}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          setOptimistic(!optimistic);
          await setFavourite(id, !optimistic);
        })
      }
      className="rounded-md p-1 text-xl leading-none hover:bg-neutral-100"
    >
      {star}
    </button>
  );
}
