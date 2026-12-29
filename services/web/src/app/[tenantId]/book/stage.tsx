import { cn } from "@/lib/utils";
import styles from "./stage.module.css";

type Props = {
  weekday: string;
  day: string;
  month: string;
  time: string | undefined;
};

/** Decoration: the same details are in the form and its summary. */
export function Stage({ weekday, day, month, time }: Props) {
  return (
    <div className={styles.scene} aria-hidden="true">
      <div className={styles.floor} />
      <div className={styles.block}>
        <div className={styles.shadow} />
        <div className={cn(styles.face, styles.side)} />
        <div className={cn(styles.face, styles.top)} />
        <div
          className={cn(
            styles.face,
            styles.front,
            "flex flex-col justify-between p-7",
          )}
        >
          <div className="flex justify-between text-xl font-medium">
            <span>{weekday}</span>
            <span>{month}</span>
          </div>
          <div
            key={`${day} ${month}`}
            className={cn(
              styles.changed,
              "-ml-2 text-[11rem] leading-[0.8] font-light tracking-[-0.07em] tabular-nums",
            )}
          >
            {day}
          </div>
          <div
            key={time}
            className={cn(
              styles.changed,
              "h-8 text-2xl font-medium tabular-nums",
            )}
          >
            {time}
          </div>
        </div>
      </div>
    </div>
  );
}
