import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import express from 'express'
import app from '../app'
import { createLocationController } from '../controllers/locationController'
import { errorHandler, notFoundHandler } from '../middleware/errorHandler'
import { StaticLocationRepository } from '../repositories/staticLocationRepository'
import { createLocationRouter } from '../routes/locationRoutes'
import { createLocationService } from '../services/locationService'
import type { LocationDataset } from '../types/location'

const DEV_FIXTURE_DATASET: LocationDataset = {
  divisions: [
    { id: 'div-1', name: 'Fixture Division One', nameBn: 'বিভাগ ১', code: 'DEV1' },
    { id: 'div-2', name: 'Fixture Division Two', nameBn: 'বিভাগ ২', code: 'DEV2' },
  ],
  districts: [
    {
      id: 'dist-1',
      divisionId: 'div-1',
      name: 'Fixture District One',
      nameBn: 'জেলা ১',
      code: 'DEV101',
    },
    {
      id: 'dist-2',
      divisionId: 'div-2',
      name: 'Fixture District Two',
      nameBn: 'জেলা ২',
      code: 'DEV201',
    },
  ],
  upazilas: [
    {
      id: 'upz-1',
      districtId: 'dist-1',
      divisionId: 'div-1',
      name: 'Fixture Upazila One',
      nameBn: 'উপজেলা ১',
      code: 'DEV10101',
    },
  ],
  cityCorporations: [
    {
      id: 'cc-1',
      districtId: 'dist-1',
      divisionId: 'div-1',
      name: 'Fixture City Corporation',
      code: 'DEVCC1',
    },
  ],
}

function createTestAppWithDataset(dataset: LocationDataset): express.Express {
  const testApp = express()
  testApp.use(express.json())
  const repo = new StaticLocationRepository(dataset)
  const service = createLocationService(repo)
  const controller = createLocationController(service)
  testApp.use('/api/locations', createLocationRouter(controller))
  testApp.use(notFoundHandler)
  testApp.use(errorHandler)
  return testApp
}

async function requestJson(
  expressApp: express.Express,
  path: string,
): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(expressApp)
    server.listen(0, '127.0.0.1', async () => {
      try {
        const address = server.address()
        if (!address || typeof address === 'string') {
          throw new Error('Failed to bind test server')
        }
        const response = await fetch(`http://127.0.0.1:${address.port}${path}`)
        const body = await response.json()
        resolve({ status: response.status, body })
      } catch (error) {
        reject(error)
      } finally {
        server.close()
      }
    })
  })
}

test('GET /api/health returns 200 ok', async () => {
  const res = await requestJson(app, '/api/health')
  assert.equal(res.status, 200)
  assert.deepEqual(res.body, {
    status: 'ok',
    message: 'LeafLens API is running',
  })
})

test('Empty default StaticLocationRepository returns empty collections and 404 for nonexistent parents', async () => {
  const divisionsRes = await requestJson(app, '/api/locations/divisions')
  assert.equal(divisionsRes.status, 200)
  assert.deepEqual(divisionsRes.body, [])

  const districtsRes = await requestJson(app, '/api/locations/districts')
  assert.equal(districtsRes.status, 200)
  assert.deepEqual(districtsRes.body, [])

  const cityCorpsRes = await requestJson(app, '/api/locations/city-corporations')
  assert.equal(cityCorpsRes.status, 200)
  assert.deepEqual(cityCorpsRes.body, [])

  const missingDivRes = await requestJson(app, '/api/locations/districts?divisionId=BD50')
  assert.equal(missingDivRes.status, 404)

  const missingDistUpazilaRes = await requestJson(app, '/api/locations/upazilas?districtId=BD5010')
  assert.equal(missingDistUpazilaRes.status, 404)

  const missingDistCcRes = await requestJson(
    app,
    '/api/locations/city-corporations?districtId=BD5010',
  )
  assert.equal(missingDistCcRes.status, 404)
})

test('All four endpoints and parent-child filtering work with fixture dataset', async () => {
  const fixtureApp = createTestAppWithDataset(DEV_FIXTURE_DATASET)

  const divisionsRes = await requestJson(fixtureApp, '/api/locations/divisions')
  assert.equal(divisionsRes.status, 200)
  assert.equal((divisionsRes.body as unknown[]).length, 2)

  const filteredDistrictsRes = await requestJson(
    fixtureApp,
    '/api/locations/districts?divisionId=div-1',
  )
  assert.equal(filteredDistrictsRes.status, 200)
  assert.deepEqual(filteredDistrictsRes.body, [DEV_FIXTURE_DATASET.districts[0]])

  const allDistrictsRes = await requestJson(fixtureApp, '/api/locations/districts')
  assert.equal(allDistrictsRes.status, 200)
  assert.equal((allDistrictsRes.body as unknown[]).length, 2)

  const upazilasRes = await requestJson(fixtureApp, '/api/locations/upazilas?districtId=dist-1')
  assert.equal(upazilasRes.status, 200)
  assert.deepEqual(upazilasRes.body, [DEV_FIXTURE_DATASET.upazilas[0]])

  const cityCorpsRes = await requestJson(
    fixtureApp,
    '/api/locations/city-corporations?districtId=dist-1',
  )
  assert.equal(cityCorpsRes.status, 200)
  assert.deepEqual(cityCorpsRes.body, [DEV_FIXTURE_DATASET.cityCorporations[0]])
})

test('Invalid query parameters return 400 VALIDATION_ERROR', async () => {
  const fixtureApp = createTestAppWithDataset(DEV_FIXTURE_DATASET)

  const missingDistrictId = await requestJson(fixtureApp, '/api/locations/upazilas')
  assert.equal(missingDistrictId.status, 400)
  assert.equal((missingDistrictId.body as { error: { code: string } }).error.code, 'VALIDATION_ERROR')

  const emptyDistrictId = await requestJson(fixtureApp, '/api/locations/upazilas?districtId=')
  assert.equal(emptyDistrictId.status, 400)
  assert.equal((emptyDistrictId.body as { error: { code: string } }).error.code, 'VALIDATION_ERROR')

  const emptyDivisionId = await requestJson(fixtureApp, '/api/locations/districts?divisionId=')
  assert.equal(emptyDivisionId.status, 400)
  assert.equal((emptyDivisionId.body as { error: { code: string } }).error.code, 'VALIDATION_ERROR')

  const emptyCcDistrictId = await requestJson(
    fixtureApp,
    '/api/locations/city-corporations?districtId=',
  )
  assert.equal(emptyCcDistrictId.status, 400)
  assert.equal((emptyCcDistrictId.body as { error: { code: string } }).error.code, 'VALIDATION_ERROR')
})

test('Nonexistent parent IDs return 404 with descriptive error codes', async () => {
  const fixtureApp = createTestAppWithDataset(DEV_FIXTURE_DATASET)

  const missingDiv = await requestJson(fixtureApp, '/api/locations/districts?divisionId=nonexistent')
  assert.equal(missingDiv.status, 404)
  assert.equal((missingDiv.body as { error: { code: string } }).error.code, 'DIVISION_NOT_FOUND')

  const missingDistUpz = await requestJson(
    fixtureApp,
    '/api/locations/upazilas?districtId=nonexistent',
  )
  assert.equal(missingDistUpz.status, 404)
  assert.equal((missingDistUpz.body as { error: { code: string } }).error.code, 'DISTRICT_NOT_FOUND')

  const missingDistCc = await requestJson(
    fixtureApp,
    '/api/locations/city-corporations?districtId=nonexistent',
  )
  assert.equal(missingDistCc.status, 404)
  assert.equal((missingDistCc.body as { error: { code: string } }).error.code, 'DISTRICT_NOT_FOUND')
})
