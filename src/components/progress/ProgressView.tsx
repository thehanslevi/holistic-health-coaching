"use client";

import { useMemo, useState } from "react";
import {
  loggedExercises,
  progression,
  ptCompliance,
  runSeries,
  weeklyVolume,
  xtrainMinutes,
} from "@/lib/analytics";
import { Card, EmptyState, SectionLabel, inputClass } from "@/components/ui";
import { BarChart, LineChart } from "@/components/progress/charts";
import { useApp } from "@/components/AppShell";

export default function ProgressView() {
  const { logs } = useApp();

  const exercises = useMemo(() => loggedExercises(logs), [logs]);
  const [exerciseId, setExerciseId] = useState<string>("");
  const activeExercise = exerciseId || exercises[0]?.id || "";

  const lift = useMemo(
    () => (activeExercise ? progression(logs, activeExercise) : []),
    [logs, activeExercise],
  );
  const volume = useMemo(() => weeklyVolume(logs), [logs]);
  const runs = useMemo(() => runSeries(logs), [logs]);
  const pt = useMemo(() => ptCompliance(logs), [logs]);
  const xtrain = useMemo(() => xtrainMinutes(logs), [logs]);

  const nothingYet =
    !exercises.length && !volume.length && !runs.length && !xtrain.length;

  return (
    <div className="px-4 pb-6 fade-up">
      <div className="py-5">
        <h1 className="text-xl font-bold text-ink">Progress</h1>
        <div className="text-xs text-muted mt-0.5">
          Derived from everything you log — no extra tracking.
        </div>
      </div>

      {nothingYet ? (
        <EmptyState
          title="Nothing to chart yet"
          hint="Log a session or two and this view comes alive."
        />
      ) : (
        <div className="space-y-3">
          {/* Lift progression */}
          <Card className="p-3.5">
            <SectionLabel>Lift progression — top set</SectionLabel>
            {exercises.length ? (
              <>
                <select
                  value={activeExercise}
                  onChange={(e) => setExerciseId(e.target.value)}
                  className={`${inputClass} mb-3`}
                >
                  {exercises.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name}
                    </option>
                  ))}
                </select>
                {lift.length ? (
                  <LineChart
                    unit="lbs"
                    series={[
                      {
                        label: "Top set",
                        color: "var(--accent)",
                        points: lift.map((p) => ({ x: p.date, y: p.value })),
                      },
                    ]}
                  />
                ) : (
                  <div className="text-xs text-faint py-4">No weighted sets for this lift yet.</div>
                )}
              </>
            ) : (
              <div className="text-xs text-faint py-4">
                Log weights on a strength session to unlock this chart.
              </div>
            )}
          </Card>

          {/* Weekly volume */}
          <Card className="p-3.5">
            <SectionLabel>Weekly volume</SectionLabel>
            {volume.length ? (
              <BarChart
                unit="lbs lifted per week (reps × weight)"
                data={volume.map((p) => ({ x: p.week, y: p.value }))}
              />
            ) : (
              <div className="text-xs text-faint py-4">No volume data yet.</div>
            )}
          </Card>

          {/* Joint response vs run load */}
          <Card className="p-3.5">
            <SectionLabel>Next-AM joint response · runs</SectionLabel>
            {runs.length ? (
              <LineChart
                yMin={0}
                series={[
                  {
                    label: "Left knee (0–10)",
                    color: "var(--red)",
                    points: runs.map((r) => ({ x: r.date, y: r.amKnee })),
                  },
                  {
                    label: "Right ankle (0–10)",
                    color: "var(--yellow)",
                    points: runs.map((r) => ({ x: r.date, y: r.amAnkle })),
                  },
                  {
                    label: "Distance (mi)",
                    color: "var(--green)",
                    points: runs.map((r) => ({ x: r.date, y: r.dist })),
                  },
                ]}
              />
            ) : (
              <div className="text-xs text-faint py-4">
                Log runs (with next-AM scores) to see the traffic-light trend.
              </div>
            )}
          </Card>

          {/* PT compliance */}
          <Card className="p-3.5">
            <SectionLabel>PT circuit compliance</SectionLabel>
            {pt.length ? (
              <BarChart
                unit="% of strength sessions with PT done"
                color="var(--green)"
                data={pt.map((p) => ({ x: p.week, y: p.value }))}
              />
            ) : (
              <div className="text-xs text-faint py-4">Logged sessions will report PT compliance.</div>
            )}
          </Card>

          {/* Cross-training */}
          <Card className="p-3.5">
            <SectionLabel>Cross-training minutes</SectionLabel>
            {xtrain.length ? (
              <BarChart
                unit="minutes per week"
                data={xtrain.map((p) => ({ x: p.week, y: p.value }))}
              />
            ) : (
              <div className="text-xs text-faint py-4">Zone 2, swims, and walks land here.</div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
