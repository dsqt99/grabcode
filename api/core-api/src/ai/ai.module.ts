import { Module } from '@nestjs/common';
import { OfferAidResultsConsumer } from './offerAid.consumer';

@Module({ providers: [OfferAidResultsConsumer] })
export class AiModule {}
