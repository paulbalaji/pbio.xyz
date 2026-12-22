export type DateDisplay = "day" | "month";

const formatters: Partial<Record<DateDisplay, Intl.DateTimeFormat>> = {};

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

  const style = display === "day" ? "day" : "month";
  formatters[style] ??= new Intl.DateTimeFormat("en-GB", {
    day: style === "day" ? "numeric" : undefined,
    month: "long",
    timeZone: "UTC",
    year: "numeric",
  });

  return formatters[style].format(parsed);
};
