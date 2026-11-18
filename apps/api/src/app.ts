import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { entities } from './entities';
import { ProjectsController } from './projects/projects.controller';
import { ProjectsService } from './projects/projects.service';
import { EventsController } from './events/events.controller';
import { EventsService } from './events/events.service';
import { AnalyticsController } from './analytics/analytics.controller';
import { JwtGuard } from './common/auth.guard';

@Module({imports:[TypeOrmModule.forFeature(entities)],controllers:[AuthController,ProjectsController,EventsController,AnalyticsController],providers:[AuthService,ProjectsService,EventsService,JwtGuard]})
export class AppModule {}
@Module({imports:[TypeOrmModule.forRoot({type:process.env.DATABASE_URL?'postgres':'sqlite',url:process.env.DATABASE_URL,database:process.env.DATABASE_URL?undefined:(process.env.SQLITE_PATH||'./signalport.sqlite'),entities,synchronize:!process.env.DATABASE_URL,logging:false}),AppModule]})
export class RootModule {}
