import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { Throttle } from '../auth/throttle';
import { DB, type Db } from '../db/client';
import { BriefJobCreateSchema, type BriefJob } from '@grabcode/contracts/schemas';
import { z } from 'zod';
import { BriefsService } from './briefs.service';

const IdSchema = z.string().uuid();

@Controller('v1/briefs')
export class BriefsController {
  /** Briefs are public (landing page, before login) and each one costs an LLM call: cap per IP. A cancelled job gives its slot back. */
  private readonly perIp: Throttle;
  /**
   * Every job, cancelled or not (HON-73): cancelling does not stop the LLM call already queued, so without this cap
   * "create, cancel, repeat" would get unlimited LLM calls past perIp.
   */
  private readonly perIpAll: Throttle;

  constructor(
    @Inject(BriefsService) private readonly briefs: BriefsService,
    @Inject(DB) db: Db,
  ) {
    this.perIp = new Throttle(db, 'brief-ip', 20, 3600_000);
    this.perIpAll = new Throttle(db, 'brief-ip-all', 60, 3600_000);
  }

  @Post()
  @HttpCode(202)
  async create(@Req() req: Request, @Body() body: unknown): Promise<BriefJob> {
    const parsed = BriefJobCreateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ message: 'Invalid request body', issues: parsed.error.issues });
    }
    // Counted atomically before queueing, so a burst cannot all pass a separate check.
    const over = await this.perIp.hit(req.ip ?? '');
    if ((await this.perIpAll.hit(req.ip ?? '')) || over) throw new HttpException({ message: 'Too many briefs, retry later' }, HttpStatus.TOO_MANY_REQUESTS);
    return this.briefs.create(parsed.data);
  }

  /**
   * "Dừng" on the web (HON-73). Public like the rest of /v1/briefs: knowing the id is the permission. The id is a random
   * UUID (gen_random_uuid, 122 random bits) that only the creating browser receives, and GET with the same id already
   * shows the whole job, so cancelling adds no new exposure. The quota slot goes back to the calling IP (normally the
   * creator's; never below 0).
   */
  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(@Req() req: Request, @Param('id') id: string): Promise<BriefJob> {
    const r = IdSchema.safeParse(id).success ? await this.briefs.cancel(id) : undefined;
    if (!r) throw new NotFoundException({ message: 'Brief job not found' });
    if (r.cancelled) await this.perIp.undo(req.ip ?? '');
    return r.job;
  }

  @Get(':id')
  async get(@Param('id') id: string): Promise<BriefJob> {
    const job = IdSchema.safeParse(id).success ? await this.briefs.get(id) : undefined;
    if (!job) throw new NotFoundException({ message: 'Brief job not found' });
    return job;
  }
}
