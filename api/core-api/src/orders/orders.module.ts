import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AssistController } from './assist.controller';
import { AssistService } from './assist.service';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { WorkerResultsConsumer } from './worker-results.consumer';

@Module({ imports: [AuthModule], controllers: [OrdersController, AssistController], providers: [OrdersService, AssistService, WorkerResultsConsumer], exports: [OrdersService] })
export class OrdersModule {}
