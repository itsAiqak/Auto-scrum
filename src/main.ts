import { inject, provideAppInitializer } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { App } from './app/app';
import { routes } from './app/app.routes';
import { PushFeedService } from './app/core/services/push-feed.service';
import { StandupService } from './app/core/services/standup.service';

bootstrapApplication(App, {
  providers: [
    provideRouter(routes),
    // My real pushes and saved plans from the NestJS backend, not awaited so the page opens straight away. Not in unit tests.
    provideAppInitializer(() => {
      const standup = inject(StandupService);
      void inject(PushFeedService).connect(standup.me.gitEmails);
      void standup.connect();
    })
  ]
}).catch(err => console.error(err));
