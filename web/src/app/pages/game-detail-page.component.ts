import { Location } from '@angular/common';
import { Component, OnDestroy, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Patch, Tag, Translator } from '../models/patch.models';
import { PatchRepository } from '../repositories/patch.repository';
import { SystemMaster, SystemRepository } from '../repositories/system.repository';
import { TagRepository } from '../repositories/tag.repository';
import { TranslatorRepository } from '../repositories/translator.repository';
import { PatchCardListComponent } from '../components/patch-card-list.component';
import { AuthService } from '../services/auth.service';

@Component({
  selector: 'app-game-detail-page',
  standalone: true,
  imports: [RouterLink, PatchCardListComponent],
  templateUrl: './game-detail-page.component.html',
  styleUrl: './game-detail-page.component.css'
})
export class GameDetailPageComponent implements OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly titleService = inject(Title);
  private readonly patchRepository = inject(PatchRepository);
  private readonly systemRepository = inject(SystemRepository);
  private readonly translatorRepository = inject(TranslatorRepository);
  private readonly tagRepository = inject(TagRepository);
  protected readonly auth = inject(AuthService);

  private readonly defaultTitle = this.titleService.getTitle();

  protected readonly patch = signal<Patch | null>(null);
  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);
  protected readonly error = signal(false);
  protected readonly translators = signal<Translator[]>([]);
  protected readonly systemMasters = signal<SystemMaster[]>([]);
  protected readonly tags = signal<Tag[]>([]);

  private currentGameId: string | null = null;

  constructor() {
    this.systemRepository.watchAll().subscribe({
      next: (systems) => this.systemMasters.set(systems),
      error: () => { /* non-critical for single card */ }
    });
    this.translatorRepository.watchAll().subscribe({
      next: (translators) => this.translators.set(translators),
      error: () => { /* non-critical for single card */ }
    });
    this.tagRepository.watchAll().subscribe({
      next: (tags) => this.tags.set(tags),
      error: () => { /* non-critical for single card */ }
    });

    this.route.paramMap.subscribe((params) => {
      const gameId = params.get('gameid')?.trim() || '';
      void this.loadGame(gameId);
    });
  }

  ngOnDestroy(): void {
    this.titleService.setTitle(this.defaultTitle);
  }

  protected goBack(): void {
    const navId = typeof window !== 'undefined' ? (window.history.state as { navigationId?: number } | null)?.navigationId : undefined;
    if (typeof navId === 'number' && navId > 1) {
      this.location.back();
      return;
    }
    void this.router.navigateByUrl('/');
  }

  protected retry(): void {
    if (this.currentGameId) {
      void this.loadGame(this.currentGameId);
    }
  }

  private async loadGame(gameId: string): Promise<void> {
    this.currentGameId = gameId;
    if (!gameId) {
      this.patch.set(null);
      this.loading.set(false);
      this.notFound.set(true);
      this.error.set(false);
      this.titleService.setTitle(this.defaultTitle);
      return;
    }

    this.loading.set(true);
    this.notFound.set(false);
    this.error.set(false);

    try {
      const found = await this.patchRepository.getById(gameId);
      if (this.currentGameId !== gameId) return;
      if (found) {
        this.patch.set(found);
        const gameTitle = found.gameTitle.trim();
        const system = found.system.trim();
        if (gameTitle) {
          this.titleService.setTitle(
            system ? `${gameTitle} [${system}] - THAI ROM DB` : `${gameTitle} - THAI ROM DB`
          );
        } else {
          this.titleService.setTitle(this.defaultTitle);
        }
      } else {
        this.patch.set(null);
        this.notFound.set(true);
        this.titleService.setTitle(this.defaultTitle);
      }
    } catch {
      if (this.currentGameId !== gameId) return;
      this.patch.set(null);
      this.error.set(true);
      this.titleService.setTitle(this.defaultTitle);
    } finally {
      if (this.currentGameId === gameId) {
        this.loading.set(false);
      }
    }
  }
}
