import { Location } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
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
export class GameDetailPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly patchRepository = inject(PatchRepository);
  private readonly systemRepository = inject(SystemRepository);
  private readonly translatorRepository = inject(TranslatorRepository);
  private readonly tagRepository = inject(TagRepository);
  protected readonly auth = inject(AuthService);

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
      } else {
        this.patch.set(null);
        this.notFound.set(true);
      }
    } catch {
      if (this.currentGameId !== gameId) return;
      this.patch.set(null);
      this.error.set(true);
    } finally {
      if (this.currentGameId === gameId) {
        this.loading.set(false);
      }
    }
  }
}
