import type { DocumentContract } from '@shared/contracts';
import { authenticate, bearer, createE2eApp, E2e, initialize } from './e2e';

describe('attachments', ():void => {

  let testApp:E2e;
  let adminToken:string;

  beforeEach(async ():Promise<void> => {
    testApp = await createE2eApp('private');
    await initialize(testApp);
    adminToken = await authenticate(testApp);
  });

  afterEach(async ():Promise<void> => {
    await testApp.close();
  });

  it('serves signed attachments publicly and rejects altered tokens', async ():Promise<void> => {
    const path:string = '/attachment-document';
    await testApp.http
      .post('/api/document')
      .query({ path })
      .set(bearer(adminToken))
      .send({ raw: '# Attachment document' })
      .expect(204);
    await testApp.http
      .post('/api/attachment')
      .query({ path, file: 'note.txt' })
      .set(bearer(adminToken))
      .attach('file', Buffer.from('attachment content'), 'note.txt')
      .expect(204);
    const document = await testApp.http
      .get('/api/document')
      .query({ path })
      .set(bearer(adminToken))
      .expect(200);
    const attachment = document.body.attachments[ 0 ] as { file:string; token:string };
    const downloaded = await testApp.http
      .get('/api/attachment')
      .query({ path, file: attachment.file, token: attachment.token })
      .expect(200)
      .expect('Content-Type', /application\/octet-stream/);
    expect(downloaded.body).toEqual(Buffer.from('attachment content'));
    await testApp.http
      .get('/api/attachment')
      .query({ path, file: 'other.txt', token: attachment.token })
      .expect(401);
    await testApp.http
      .delete('/api/attachment')
      .query({ path, file: attachment.file })
      .set(bearer(adminToken))
      .expect(204);
    await testApp.http
      .get('/api/attachment')
      .query({ path, file: attachment.file, token: attachment.token })
      .expect(404);
  });

  it('stores and serves attachments with non-English file names', async ():Promise<void> => {
    const path:string = '/文档';
    await testApp.http
      .post('/api/document')
      .query({ path })
      .set(bearer(adminToken))
      .send({ raw: '# 文档' })
      .expect(204);
    await testApp.http
      .post('/api/attachment')
      .query({ path, file: '笔记 été.txt' })
      .set(bearer(adminToken))
      .attach('file', Buffer.from('attachment content'), '笔记 été.txt')
      .expect(204);
    const document = await testApp.http
      .get('/api/document')
      .query({ path })
      .set(bearer(adminToken))
      .expect(200);
    const attachment = document.body.attachments[ 0 ] as { file:string; token:string };
    expect(attachment.file).toBe('笔记-été.txt');
    const downloaded = await testApp.http
      .get('/api/attachment')
      .query({ path, file: attachment.file, token: attachment.token })
      .expect(200)
      .expect('Content-Disposition', `attachment; filename="__-_t_.txt"; filename*=UTF-8''${ encodeURIComponent('笔记-été.txt') }`);
    expect(downloaded.body).toEqual(Buffer.from('attachment content'));
  });

  it('rejects invalid attachment uploads and removals', async ():Promise<void> => {
    await testApp.http
      .post('/api/attachment')
      .query({ path: '/missing', file: 'note.txt' })
      .set(bearer(adminToken))
      .attach('file', Buffer.from('attachment content'), 'note.txt')
      .expect(404);
    await testApp.http
      .post('/api/document')
      .query({ path: '/attachment-document' })
      .set(bearer(adminToken))
      .send({ raw: '# Attachment document' })
      .expect(204);
    await testApp.http
      .post('/api/attachment')
      .query({ path: '/attachment-document', file: 'note.txt' })
      .set(bearer(adminToken))
      .expect(400);
    await testApp.http
      .delete('/api/attachment')
      .query({ path: '/attachment-document', file: 'missing.txt' })
      .set(bearer(adminToken))
      .expect(404);
  });

  it('protects document content from attachment uploads and removals', async ():Promise<void> => {
    const path:string = '/reserved-attachment';
    await testApp.http.post('/api/document').query({ path }).set(bearer(adminToken))
      .send({ raw: '# Original document' }).expect(204);
    await testApp.http.post('/api/attachment').query({ path, file: 'CONTENT.MD' }).set(bearer(adminToken))
      .attach('file', Buffer.from('Replacement'), 'CONTENT.MD').expect(400);
    await testApp.http.delete('/api/attachment').query({ path, file: 'content.md.' }).set(bearer(adminToken))
      .expect(400);
    await testApp.http.get('/api/document').query({ path }).set(bearer(adminToken))
      .expect(200)
      .expect(({ body }):void => expect(body.content.raw).toContain('# Original document'));
  });

});

describe('attachment response headers', ():void => {
  it.each([
    [ 'application/xml', 'attachment', 'application/octet-stream' ],
    [ 'image/svg+xml', 'attachment', 'application/octet-stream' ],
    [ 'text/html', 'attachment', 'application/octet-stream' ],
    [ 'application/xhtml+xml', 'attachment', 'application/octet-stream' ],
    [ 'application/octet-stream', 'attachment', 'application/octet-stream' ],
    [ 'image/png', 'inline', 'image/png' ],
    [ 'application/pdf', 'inline', 'application/pdf' ],
  ])('serves detected %s as %s', async (detectedType, disposition, contentType):Promise<void> => {
    const testApp = await createE2eApp('private', detectedType);
    try {
      await initialize(testApp);
      const token = await authenticate(testApp);
      const path = '/';
      const file = 'preview.png';
      await testApp.http.post('/api/attachment').query({ path, file }).set(bearer(token))
        .attach('file', Buffer.from('test attachment'), file).expect(204);
      const document = await testApp.http.get('/api/document').query({ path }).set(bearer(token)).expect(200);
      const attachment = (document.body as DocumentContract).attachments[ 0 ];
      await testApp.http.get('/api/attachment').query({ path, file, token: attachment.token }).expect(200)
        .expect('Content-Type', contentType)
        .expect('Content-Disposition', `${ disposition }; filename="preview.png"; filename*=UTF-8''preview.png`)
        .expect('X-Content-Type-Options', 'nosniff')
        .expect('Content-Security-Policy', "default-src 'none'; sandbox");
    } finally {
      await testApp.close();
    }
  });
});
