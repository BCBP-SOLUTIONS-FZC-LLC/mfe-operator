// W-8 against R&G's pinned Swagger (test/contract/swagger/llm-retrieval-generation.yaml, OpenAPI 3.1, pinned
// in PIN.json with the R&G commit it was read at). The IAM harness reads Swagger 2, so this file checks W-8
// itself: the operation exists, the request the adapter sends validates against `RematerialiseRequest` and
// carries nothing the schema does not declare, the 202 reader accepts `RematerialiseResponse`, and every
// status the screen maps is declared by the operation. A change to W-8 in a re-pin fails here.
import { createTestPlatform } from '@bcbp-solutions-fzc-llc/frontend-sdk/testing'
import Ajv from 'ajv'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core'
import { parse } from 'yaml'
import { createGenerationsAdapter } from '../../src/infrastructure/api/generations.http'
import { client, stubServer } from './harness'

type Schema = Record<string, unknown>
interface Operation {
  parameters?: { in: string; name: string; required?: boolean; schema?: Schema }[]
  requestBody?: { required?: boolean; content: Record<string, { schema: Schema }> }
  responses: Record<string, { description?: string; content?: Record<string, { schema: Schema }> }>
}
const doc = parse(readFileSync(join(__dirname, 'swagger/llm-retrieval-generation.yaml'), 'utf8')) as {
  openapi: string
  paths: Record<string, Record<string, Operation>>
  components: { schemas: Record<string, Schema> }
}
const PATH = '/api/v1/operator/generations/{generation_id}/rematerialise'
const op = doc.paths[PATH]!['post']!

const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: true })
ajv.addFormat('uuid', /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
ajv.addFormat('date-time', (v: string) => !Number.isNaN(Date.parse(v)))
const validate = (name: string) => ajv.compile({ $ref: `#/components/schemas/${name}`, components: doc.components })
const errors = (name: string, value: unknown): string[] => {
  const v = validate(name)
  return v(value) ? [] : (v.errors ?? []).map((e) => `${e.instancePath} ${e.message}`)
}

const GEN = '0b9d7c1e-5a3f-4d2c-9e8b-7a6f5e4d3c2b'
const TENANT = '6f1c2a9e-3b4d-4e5f-8a7b-9c0d1e2f3a4b'
const answer = { generation_id: GEN, artefact_id: '7777aaaa-5a3f-4d2c-9e8b-7a6f5e4d3c2b', workflow_id: 'wf-1', rematerialised_at: '2026-12-18T08:00:00Z' }

beforeEach(() => {
  createTestPlatform()
})
afterEach(() => {
  rs.unstubAllGlobals()
})

describe('W-8 in R&G\'s pinned Swagger', () => {
  it('is OpenAPI 3.1 and declares the route the adapter calls, with a required JSON body', () => {
    expect(doc.openapi).toMatch(/^3\.1/)
    expect(op.parameters).toContainEqual(expect.objectContaining({ in: 'path', name: 'generation_id', required: true }))
    expect(op.requestBody?.required).toBe(true)
    expect(Object.keys(op.requestBody!.content)).toEqual(['application/json'])
    expect(op.requestBody!.content['application/json']!.schema).toEqual({ $ref: '#/components/schemas/RematerialiseRequest' })
  })

  it('the request the adapter sends validates, uses the declared path and carries only declared fields', async () => {
    const server = stubServer()
    server.reply(202, answer)
    await createGenerationsAdapter({ client: client() }).rematerialise(TENANT, GEN, '  OPS-1 ', 'run lost')
    const sent = server.calls[0]!
    expect(sent.method).toBe('POST')
    expect(sent.pathname).toBe(PATH.replace('{generation_id}', GEN))
    expect(errors('RematerialiseRequest', sent.body)).toEqual([])
    const declared = Object.keys((doc.components.schemas['RematerialiseRequest']!['properties'] as Record<string, unknown>))
    expect(Object.keys(sent.body as object).filter((k) => !declared.includes(k))).toEqual([])
    expect(sent.body).toEqual({ tenant_id: TENANT, ticket_ref: 'OPS-1', reason: 'run lost' })
  })

  it('the bounds the form enforces are the schema\'s: ticket 1 to 128, reason at most 512, tenant a uuid', () => {
    const base = { tenant_id: TENANT, ticket_ref: 'T' }
    expect(errors('RematerialiseRequest', base)).toEqual([])
    expect(errors('RematerialiseRequest', { ...base, ticket_ref: '' })).not.toEqual([])
    expect(errors('RematerialiseRequest', { ...base, ticket_ref: 'x'.repeat(128) })).toEqual([])
    expect(errors('RematerialiseRequest', { ...base, ticket_ref: 'x'.repeat(129) })).not.toEqual([])
    expect(errors('RematerialiseRequest', { ...base, reason: 'x'.repeat(512) })).toEqual([])
    expect(errors('RematerialiseRequest', { ...base, reason: 'x'.repeat(513) })).not.toEqual([])
    expect(errors('RematerialiseRequest', { ticket_ref: 'T' })).not.toEqual([])
    expect(errors('RematerialiseRequest', { ...base, tenant_id: 'not-a-uuid' })).not.toEqual([])
  })

  it('the 202 answer validates, and the adapter reads it into the domain value', async () => {
    expect(errors('RematerialiseResponse', answer)).toEqual([])
    expect(op.responses['202']!.content!['application/json']!.schema).toEqual({ $ref: '#/components/schemas/RematerialiseResponse' })
    const server = stubServer()
    server.reply(202, answer)
    const result = await createGenerationsAdapter({ client: client() }).rematerialise(TENANT, GEN, 'OPS-1')
    expect(result).toEqual({ generationId: GEN, artefactId: answer.artefact_id, workflowId: 'wf-1', rematerialisedAt: answer.rematerialised_at })
  })

  it('declares every status the screen maps, as problem+json, with the error code the screen reads', () => {
    const mapped: [string, string][] = [
      ['400', 'VALIDATION_FAILED'],
      ['403', 'OPERATOR_REQUIRED'],
      ['404', 'ARTEFACT_NOT_FOUND'],
      ['409', 'WORKFLOW_STATE_CONFLICT'],
      ['503', 'WORKFLOW_ENGINE_UNAVAILABLE'],
    ]
    for (const [status, code] of mapped) {
      const r = op.responses[status]
      expect(r, `${status} is declared`).toBeDefined()
      expect(Object.keys(r!.content!)).toEqual(['application/problem+json'])
      expect(r!.description).toContain(code)
    }
  })

  it('a problem body of each declared error validates against `Problem`, with the field list the form reads', () => {
    const base = { type: 'https://errors.company.com/platform/bad-request', title: 'Bad request', status: 400, errorCode: 'VALIDATION_FAILED', traceId: 't' }
    expect(errors('Problem', { ...base, validationErrors: [{ field: 'ticket_ref', message: 'x' }] })).toEqual([])
    expect(errors('Problem', { title: 'x' })).not.toEqual([])
  })
})
