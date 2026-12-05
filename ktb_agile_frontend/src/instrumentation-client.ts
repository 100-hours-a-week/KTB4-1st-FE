// This file configures the initialization of Sentry on the client.
// The added config here will be used whenever a users loads a page in their browser.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";
import { runAfterFirstScreen } from "@/utils/afterFirstScreen";

Sentry.init({
  dsn: "https://5759ee0e8b286d5440300707b9f7973f@o4512173324500992.ingest.us.sentry.io/4512173333217280",

  // Replay(화면 녹화)는 첫 화면에 필요 없으므로 init에 넣지 않고, 아래에서 첫 화면 뒤에 붙입니다.

  // Define how likely traces are sampled. Adjust this value in production, or use tracesSampler for greater control.
  tracesSampleRate: 1,

  // Define how likely Replay events are sampled.
  // This sets the sample rate to be 10%. You may want this to be 100% while
  // in development and sample at a lower rate in production
  replaysSessionSampleRate: 0.1,

  // Define how likely Replay events are sampled when an error occurs.
  replaysOnErrorSampleRate: 1.0,

  dataCollection: {
    // To disable sending user data and HTTP bodies, uncomment the lines below. For more info visit:
    // https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/options/#dataCollection
    // userInfo: false,
    // httpBodies: [],
  },
});

// Replay 코드(약 120 KB)를 첫 화면 JS에서 빼고, 첫 상호작용 또는 load 뒤 2초에 불러옵니다.
// 샘플링(replaysSessionSampleRate, replaysOnErrorSampleRate)은 위 init 설정을 그대로 씁니다.
// @sentry/nextjs 전체가 아니라 @sentry/replay만 불러와, 쓰지 않는 코드(피드백 위젯 등)가 딸려 오지 않게 합니다.
// @sentry/nextjs의 replayIntegration도 이 패키지의 것을 그대로 다시 내보낸 것이라 동작은 같습니다.
runAfterFirstScreen(() => {
  void import("@sentry/replay").then(({ replayIntegration }) => {
    Sentry.addIntegration(replayIntegration());
  });
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
