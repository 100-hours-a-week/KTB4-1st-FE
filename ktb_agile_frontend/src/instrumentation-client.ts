// This file configures the initialization of Sentry on the client.
// The added config here will be used whenever a users loads a page in their browser.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";
import { runAfterFirstScreen } from "@/utils/afterFirstScreen";
import { isReplaySampled } from "@/utils/replaySampling";

Sentry.init({
  dsn: "https://5759ee0e8b286d5440300707b9f7973f@o4512173324500992.ingest.us.sentry.io/4512173333217280",

  // Replay(화면 녹화)는 첫 화면에 필요 없으므로 init에 넣지 않고, 아래에서 첫 화면 뒤에 붙입니다.

  // Define how likely traces are sampled. Adjust this value in production, or use tracesSampler for greater control.
  tracesSampleRate: 1,

  // 녹화할 세션(10%)은 아래 isReplaySampled에서 미리 뽑고, 뽑힌 세션만 Replay를 받습니다.
  // 그래서 Replay를 받은 세션은 처음부터 끝까지 녹화하도록 100%로 둡니다.
  // (여기를 0.1로 두면 10% 중 다시 10%만 녹화되어 1%가 됩니다.)
  replaysSessionSampleRate: 1.0,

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
// 녹화 대상으로 뽑힌 세션(REPLAY_SESSION_SAMPLE_RATE, 10%)만 불러오고, 나머지 세션은 Replay를 받지도 실행하지도 않습니다.
// 이 때문에 뽑히지 않은 세션은 에러가 나도 화면 녹화가 없지만, 에러 자체는 Sentry에 그대로 남습니다.
// @sentry/nextjs 전체가 아니라 @sentry/replay만 불러와, 쓰지 않는 코드(피드백 위젯 등)가 딸려 오지 않게 합니다.
// @sentry/nextjs의 replayIntegration도 이 패키지의 것을 그대로 다시 내보낸 것이라 동작은 같습니다.
if (isReplaySampled()) {
  runAfterFirstScreen(() => {
    void import("@sentry/replay").then(({ replayIntegration }) => {
      Sentry.addIntegration(replayIntegration());
    });
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
