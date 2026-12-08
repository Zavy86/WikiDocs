import { ApplicationConfig, importProvidersFrom, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { MAT_ICON_DEFAULT_OPTIONS } from '@angular/material/icon';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { provideRouter, withHashLocation } from '@angular/router';
import DOMPurify from 'dompurify';
import { MARKED_OPTIONS, provideMarkdown, SANITIZE } from 'ngx-markdown';
import { InformationService } from 'src/app/services/information.service';
import { ParserService } from 'src/app/services/parser.service';
import { SettingsService } from 'src/app/services/settings.service';
import { routes } from 'src/app/app.routes';

export const appConfig:ApplicationConfig = {
  providers: [
    {
      provide: MAT_ICON_DEFAULT_OPTIONS,
      useValue: { fontSet: 'material-symbols-outlined' }
    },
    importProvidersFrom(MatSnackBarModule),
    provideAppInitializer(():Promise<void> => {
      inject(SettingsService).restore();
      const informationService:InformationService = inject(InformationService);
      void informationService.load();
      const parserService:ParserService = inject(ParserService);
      return parserService.loadMarkdownPlugins();
    }),
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(),
    provideMarkdown({
      markedOptions: {
        provide: MARKED_OPTIONS,
        useValue: {
          gfm: true,
          breaks: false,
        },
      },
      sanitize: {
        provide: SANITIZE,
        // Documents may contain raw HTML: keep the markup the viewer and its extensions need,
        // but strip scripts, event handlers and javascript: URLs before it reaches innerHTML.
        useValue: (html:string):string => DOMPurify.sanitize(html, {
          ADD_TAGS: [ 'iframe' ],
          ADD_ATTR: [ 'allow', 'allowfullscreen', 'loading', 'target' ],
        }),
      },
    }),
    provideRouter(routes, withHashLocation()),
  ],
};
