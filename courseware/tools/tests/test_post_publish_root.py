import unittest
from courseware.tools.post_publish import validate_assignment


class RootProductionOwnershipTests(unittest.TestCase):
    def test_root_slot_must_name_the_actual_root_owner(self):
        identity = {'editionId': 'e', 'revisionId': 'r', 'nodeId': 'n'}
        row = {**identity, 'sourceSlug': 'lesson', 'owner': '/root'}
        ledger = {'pilot': {'active': {'root': row}}}
        self.assertEqual(validate_assignment(ledger, 'root', identity, 'lesson', batch_key='pilot')[1], row)
        row['owner'] = '/root/another_worker'
        with self.assertRaisesRegex(ValueError, 'owner mismatch'):
            validate_assignment(ledger, 'root', identity, 'lesson', batch_key='pilot')

    def test_existing_delegated_slots_keep_their_exact_owner_boundary(self):
        identity = {'editionId': 'e', 'revisionId': 'r', 'nodeId': 'n'}
        row = {**identity, 'sourceSlug': 'lesson', 'owner': '/root/worker'}
        ledger = {'pilot': {'active': {'worker': row}}}
        validate_assignment(ledger, 'worker', identity, 'lesson', batch_key='pilot')
        row['owner'] = '/root'
        with self.assertRaisesRegex(ValueError, 'owner mismatch'):
            validate_assignment(ledger, 'worker', identity, 'lesson', batch_key='pilot')


if __name__ == '__main__':
    unittest.main()
