import {
  Body,
  Controller,
  Delete,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuthGuard, RolesGuard } from '../auth/auth.guard';
import { AuthUser, Roles } from '../auth/auth.types';

const CreateArticleSchema = z.object({
  categoryId: z.string().min(1),
  title: z.string().min(3).max(180),
  summary: z.string().max(400).default(''),
  contentMarkdown: z.string().min(10),
  keywords: z.array(z.string()).default([]),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).default('DRAFT'),
});

const UpdateArticleSchema = CreateArticleSchema.partial();

@Controller('kb')
export class KbController {
  constructor(private readonly prisma: PrismaService) {}

  @UseGuards(AuthGuard)
  @Get('categories')
  listCategories(@Req() req: { user: AuthUser }) {
    return this.prisma.kbCategory.findMany({
      where: { organizationId: req.user.organizationId },
      orderBy: { sortOrder: 'asc' },
    });
  }

  @UseGuards(AuthGuard)
  @Get('articles')
  async listArticles(
    @Req() req: { user: AuthUser },
    @Query('status') status?: string,
    @Query('q') q?: string,
  ) {
    const articles = await this.prisma.kbArticle.findMany({
      where: {
        organizationId: req.user.organizationId,
        ...(status && status !== 'ALL' ? { status: status as any } : {}),
      },
      include: { category: true },
      orderBy: { updatedAt: 'desc' },
    });
    if (!q?.trim()) return articles;
    const needle = q.toLowerCase();
    return articles.filter(
      (a) =>
        a.title.toLowerCase().includes(needle) ||
        a.contentMarkdown.toLowerCase().includes(needle) ||
        a.keywords.some((k) => k.toLowerCase().includes(needle)),
    );
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'AGENT')
  @Post('articles')
  async createArticle(
    @Req() req: { user: AuthUser },
    @Body(new ZodValidationPipe(CreateArticleSchema)) body: z.infer<typeof CreateArticleSchema>,
  ) {
    const slugBase = body.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const slug = `${slugBase}-${Date.now().toString(36)}`;
    const targetStatus = req.user.role === 'AGENT' ? 'DRAFT' : body.status;

    return this.prisma.kbArticle.create({
      data: {
        organizationId: req.user.organizationId,
        categoryId: body.categoryId,
        title: body.title,
        slug,
        summary: body.summary || body.contentMarkdown.slice(0, 180),
        contentMarkdown: body.contentMarkdown,
        keywords: body.keywords,
        status: targetStatus,
        authorId: req.user.sub,
      },
      include: { category: true },
    });
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'AGENT')
  @Patch('articles/:id')
  async updateArticle(
    @Req() req: { user: AuthUser },
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateArticleSchema)) body: z.infer<typeof UpdateArticleSchema>,
  ) {
    const existing = await this.prisma.kbArticle.findFirst({
      where: { id, organizationId: req.user.organizationId },
    });
    if (!existing) throw new NotFoundException('KB article not found');

    return this.prisma.kbArticle.update({
      where: { id },
      data: body as any,
      include: { category: true },
    });
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR')
  @Delete('articles/:id')
  async deleteArticle(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    await this.prisma.kbArticle.deleteMany({
      where: { id, organizationId: req.user.organizationId },
    });
    return { deleted: true };
  }
}

@Module({
  controllers: [KbController],
})
export class KbModule {}
