export type DateDisplay = "day" | "month";

const parseDate = (date: string) => {
  const [year, month, day] = date.split("-").map(Number);

  if (!year || !month || !day) {
    return undefined;
  }

  return new Date(Date.UTC(year, month - 1, day));
};

export const formatDateLabel = (date: string | undefined, display: DateDisplay = "month") => {
  if (!date) {
    return undefined;
  }

  const parsed = parseDate(date);

  if (!parsed) {
    return undefined;
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: display === "day" ? "numeric" : undefined,
    month: "long",
    timeZone: "UTC",
    year: "numeric",
  }).format(parsed);
};
