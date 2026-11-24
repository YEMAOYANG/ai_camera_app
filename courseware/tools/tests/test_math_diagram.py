import unittest
from courseware.tools.math_diagram import validate


class ExactDiagramContracts(unittest.TestCase):
    def test_a_move_cannot_create_or_destroy_members(self):
        with self.assertRaises(ValueError):
            validate({'kind':'ten-sequence','left':7,'right':5,'moved':6})
        validate({'kind':'ten-sequence','left':7,'right':5,'moved':3})

    def test_a_branch_must_partition_the_whole_second_group(self):
        with self.assertRaises(ValueError):
            validate({'kind':'branch','left':7,'right':5,'first':3,'second':3})
        validate({'kind':'branch','left':7,'right':5,'first':3,'second':2})

    def test_fractional_and_negative_object_counts_are_rejected(self):
        for value in [-1,2.5,True]:
            with self.assertRaises(ValueError):validate({'kind':'groups','left':value,'right':4})


if __name__=='__main__':unittest.main()
