import {
  Controller,
  Get,
  Header,
  Headers,
  Injectable,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AccessService } from '../auth/access.service.js';
import { AuthService, type Actor } from '../auth/auth.service.js';
import { MAX_FILE_BYTES } from './file-types.js';
import { FilesService, type Upload } from './files.service.js';

type UploadRequest = {
  headers: { authorization?: string };
  actor: Actor;
};

// Guards run before interceptors, so nobody else can make the server read a
// large request body.
@Injectable()
export class UploadGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly access: AccessService,
  ) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<UploadRequest>();
    request.actor = await this.auth.authenticate(request.headers.authorization);
    this.access.role(request.actor, 'INSTRUCTOR');
    return true;
  }
}

@Controller('files')
export class FilesController {
  constructor(
    private readonly files: FilesService,
    private readonly auth: AuthService,
  ) {}
  // POST /files (multipart field "file")
  @Post()
  @UseGuards(UploadGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0 },
      defParamCharset: 'utf8',
    } as Parameters<typeof FileInterceptor>[1]),
  )
  upload(@UploadedFile() file: Upload, @Req() request: UploadRequest) {
    return this.files.upload(file, request.actor);
  }
  // GET /files/:id
  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async read(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') h?: string,
  ) {
    const file = await this.files.read(id, await this.auth.authenticate(h));
    return new StreamableFile(file.data, {
      type: file.mimeType,
      length: file.data.length,
      disposition: `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    });
  }
}
