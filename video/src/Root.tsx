import React from "react";
import { Composition } from "remotion";
import { Launch, FLOPX_LAUNCH_FRAMES, LaunchProps } from "./Launch";

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="FlopxLaunch"
      component={Launch}
      durationInFrames={FLOPX_LAUNCH_FRAMES}
      fps={30}
      width={1920}
      height={1080}
      defaultProps={{ h100: 2.72, dateLine: "OFFICIAL LAUNCH · 2026" } satisfies LaunchProps}
    />
  );
};
