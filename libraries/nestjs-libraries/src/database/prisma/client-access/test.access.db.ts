// A workspace with two clients over the throwaway database: the real
// repositories, nothing outside the database
import { PrismaClient, Role, State } from '@prisma/client';
import { ClientAccessRepository } from './client.access.repository';
import { ClientAccessService } from './client.access.service';
import { MemberScope } from './member.scope';

export const databaseUrl = process.env.ACCESS_TEST_DATABASE_URL;

const DAY = 24 * 60 * 60 * 1000;

export const setup = () => {
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  const model = { model: prisma } as any;
  const repository = new ClientAccessRepository(
    model,
    model,
    model,
    model,
    model,
    model,
    model,
    model,
    model,
    model,
    model,
    model
  );
  const access = new ClientAccessService(repository);

  const run = `access-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let count = 0;
  const next = () => `${run}-${++count}`;

  const addUser = async (
    organizationId: string,
    role: Role,
    clientIds?: string[]
  ) => {
    const id = next();
    await prisma.user.create({
      data: {
        id,
        email: `${id}@example.com`,
        providerName: 'LOCAL',
        timezone: 0,
        organizations: {
          create: {
            organizationId,
            role,
            ...(clientIds
              ? {
                  limited: true,
                  clients: {
                    create: clientIds.map((customerId) => ({ customerId })),
                  },
                }
              : {}),
          },
        },
      },
    });
    return id;
  };

  const addClient = async (orgId: string) =>
    (await prisma.customer.create({ data: { orgId, name: next() } })).id;

  const addChannel = async (
    organizationId: string,
    customerId: string | null
  ) => {
    const id = next();
    await prisma.integration.create({
      data: {
        id,
        internalId: `internal-${id}`,
        organizationId,
        customerId,
        name: id,
        providerIdentifier: 'x',
        type: 'social',
        token: 'fixture-token',
        postingTimes: JSON.stringify([{ time: customerId ? 100 : 200 }]),
      },
    });
    return id;
  };

  const addPost = async (
    organizationId: string,
    integrationId: string,
    data: { state?: State; group?: string; publishDate?: Date } & Record<
      string,
      unknown
    > = {}
  ) => {
    const id = next();
    await prisma.post.create({
      data: {
        id,
        organizationId,
        integrationId,
        content: `<p>news ${id}</p>`,
        group: next(),
        delay: 0,
        settings: '{}',
        image: '[]',
        state: 'QUEUE',
        publishDate: new Date(Date.now() + DAY),
        ...data,
      },
    });
    return id;
  };

  const addMedia = async (
    organizationId: string,
    uploadedBy: string | null
  ) => {
    const id = next();
    await prisma.media.create({
      data: {
        id,
        organizationId,
        name: id,
        path: `https://files.example.com/${id}.png`,
        uploadedBy,
      },
    });
    return { id, path: `https://files.example.com/${id}.png` };
  };

  const createOrg = async () => {
    const id = next();
    await prisma.organization.create({ data: { id, name: id } });
    const clientA = await addClient(id);
    const clientB = await addClient(id);
    const a = await addChannel(id, clientA);
    const b = await addChannel(id, clientB);
    const loose = await addChannel(id, null);
    const owner = await addUser(id, 'SUPERADMIN');
    const admin = await addUser(id, 'ADMIN');
    const member = await addUser(id, 'USER', [clientA]);
    const free = await addUser(id, 'USER');
    const scope: MemberScope = { userId: member, customerIds: [clientA] };
    const posts = {
      a: await addPost(id, a),
      b: await addPost(id, b),
      loose: await addPost(id, loose),
    };
    return {
      id,
      clientA,
      clientB,
      a,
      b,
      loose,
      owner,
      admin,
      member,
      free,
      scope,
      posts,
    };
  };

  return {
    prisma,
    model,
    repository,
    access,
    next,
    createOrg,
    addUser,
    addClient,
    addChannel,
    addPost,
    addMedia,
  };
};

export type Context = ReturnType<typeof setup>;
export type Org = Awaited<ReturnType<Context['createOrg']>>;
