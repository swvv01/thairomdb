import { Component, OnDestroy, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NgIf } from '@angular/common';
import { ArticlePreviewComponent } from '../components/article-preview.component';
import { ArticleRepository } from '../repositories/article.repository';
import { Article } from '../models/article.models';

@Component({ selector: 'app-article-page', standalone: true, imports: [NgIf, RouterLink, ArticlePreviewComponent], templateUrl: './article-page.component.html', styleUrl: './article-page.component.css' })
export class ArticlePageComponent implements OnDestroy {
  private readonly titleService = inject(Title);
  private readonly defaultTitle = this.titleService.getTitle();
  protected article: Article | null = null;
  protected loading = true;
  protected backLink = true;

  constructor(route: ActivatedRoute, repo: ArticleRepository) {
    this.backLink = route.snapshot.data['backLink'] !== false;
    route.paramMap.subscribe(async (params) => {
      this.loading = true;
      const includeDrafts = route.snapshot.data['includeDrafts'] === true;
      this.article = await repo.bySlug(params.get('slug') ?? '', includeDrafts);
      const articleTitle = this.article?.title?.trim() ?? '';
      this.titleService.setTitle(articleTitle ? `${articleTitle} - THAI ROM DB` : this.defaultTitle);
      this.loading = false;
    });
  }

  ngOnDestroy(): void {
    this.titleService.setTitle(this.defaultTitle);
  }
}
