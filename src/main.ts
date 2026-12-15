import { inject, provideAppInitializer } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { App } from './app/app';
import { routes } from './app/app.routes';
import { PushFeedService } from './app/core/services/push-feed.service';
import { StandupService } from './app/core/services/standup.service';
import { RecapService } from './app/core/services/recap.service';
import { JiraTeamService } from './app/core/services/jira-team.service';

bootstrapApplication(App, {
  providers: [
    provideRouter(routes),
    // My real pushes from the NestJS backend, not awaited so the page opens straight away. Not in unit tests.
    provideAppInitializer(() => {
      const standup = inject(StandupService);
      void inject(PushFeedService).connect(standup.me.gitEmails);
      // Everyone's plan for the standup, for who's ready.
      void standup.loadDayPlans(standup.latestDate);
      // AI recap of yesterday from the backend's local LLM (10–20 s), after my plans so it sees the notes I typed about it.
      const recap = inject(RecapService);
      void standup.loadMyPlans().then(() => recap.load(standup.me.gitEmails, standup.myStandup().yesterdayDate, standup.myStandup().notes, standup.summarySkip()));
      // The team board's people from Jira, then their real pushes.
      const pushFeed = inject(PushFeedService);
      void inject(JiraTeamService).start(standup.latestDate).then(() => pushFeed.loadTeam(standup.teammateEmails()));
    })
  ]
}).catch(err => console.error(err));
