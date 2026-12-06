import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AssistAnswerSchema, AssistCreateSchema, type AssistJob, type ScopeFlagList } from '@grabcode/contracts/schemas';
import type { z } from 'zod';
import { readCookie } from '../auth/auth.controller';
import { AuthService, SESSION_COOKIE } from '../auth/auth.service';
import { AssistService } from './assist.service';

const parse = <S extends z.ZodTypeAny>(schema: S, body: unknown): z.output<S> => {
  const r = schema.safeParse(body);
  if (!r.success) throw new BadRequestException({ message: 'Invalid request', issues: r.error.issues });
  return r.data;
};

/** HON-76 C1: chat suggestions. Parties of the order only; nothing here sends a message or changes the order. */
@Controller('v1/orders/:id/assist')
export class AssistController {
  constructor(
    @Inject(AssistService) private readonly assist: AssistService,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  private async uid(req: Request) {
    return (await this.auth.requireUser(readCookie(req, SESSION_COOKIE))).id;
  }

  @Post()
  @HttpCode(202)
  async create(@Req() req: Request, @Param('id') id: string, @Body() body: unknown): Promise<AssistJob> {
    return this.assist.create(await this.uid(req), id, parse(AssistCreateSchema, body ?? {}));
  }

  // Declared before ':jobId' so "flags" is not read as a job id.
  @Get('flags')
  async flags(@Req() req: Request, @Param('id') id: string): Promise<ScopeFlagList> {
    return { flags: await this.assist.flags(await this.uid(req), id) };
  }

  @Get(':jobId')
  async get(@Req() req: Request, @Param('id') id: string, @Param('jobId') jobId: string): Promise<AssistJob> {
    return this.assist.get(await this.uid(req), id, jobId);
  }

  @Post(':jobId/answer')
  @HttpCode(204)
  async answer(@Req() req: Request, @Param('id') id: string, @Param('jobId') jobId: string, @Body() body: unknown): Promise<void> {
    await this.assist.answer(await this.uid(req), id, jobId, parse(AssistAnswerSchema, body).accepted);
  }
}
