import React from "react";
import { Composition } from "remotion";
import { Launch, FLOPX_LAUNCH_FRAMES, LaunchProps } from "./Launch";
import { V06, V06_FRAMES, V06Props } from "./V06";

export const RemotionRoot: React.FC = () => {
  return (
    <>
    <Composition
      id="FlopxLaunch"
      component={Launch}
      durationInFrames={FLOPX_LAUNCH_FRAMES}
      fps={30}
      width={1920}
      height={1080}
      defaultProps={{ h100: 2.72, dateLine: "OFFICIAL LAUNCH · 2026" } satisfies LaunchProps}
    />
    <Composition
      id="FlopxV06"
      component={V06}
      durationInFrames={V06_FRAMES}
      fps={30}
      width={1920}
      height={1080}
      defaultProps={{ date: "02 DEC 2026", h100: 2.56, rtx4090: { akash: 0.34, lium: 0.45, nosana: 0.4, index: 0.4 }, fit: { needGb: 158.3, setup: "4x L40", perHour: 1.32 } } satisfies V06Props}
    />
    </>
  );
};
