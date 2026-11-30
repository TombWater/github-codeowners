import {
  anyReviewerApprovers,
  describeMembers,
  describeOwner,
  sortOwners,
} from '../core/ownership';

let highlightedOwner;

export const createOwnerLabels = ({owners, ownershipData, onOwnerClick}) => {
  const {ownerApprovals, teamMembers} = ownershipData;
  const labels = [];

  if (owners?.size > 0) {
    sortOwners(owners, ownershipData).forEach((owner) => {
      const {approved, isYours, unknown} = describeOwner(owner, ownershipData);
      const label = createLabel(owner, {
        userOwns: isYours,
        approved,
        unknown,
        members: describeMembers(teamMembers.get(owner), ownershipData),
        onOwnerClick,
      });
      labels.push(label);
    });
  } else {
    // Anyone with write access can approve, so it counts as the user's,
    // unless they have none: then it's gray, as nothing is theirs to do
    const cantApprove = ownershipData.canWrite === false;
    const label = createLabel('any reviewer', {
      userOwns: !cantApprove,
      approved: ownerApprovals.size > 0,
      cantApprove,
      members: describeMembers(
        anyReviewerApprovers(ownershipData),
        ownershipData
      ),
      onOwnerClick,
    });
    labels.push(label);
  }

  return labels;
};

const createLabel = (
  owner,
  {
    userOwns,
    approved,
    unknown = false,
    cantApprove = false,
    members,
    onOwnerClick,
  }
) => {
  const container = document.createElement('span');
  container.classList.add('ghco-label-container');

  const label = document.createElement('button');
  const checkmark = approved ? '✓ ' : '';
  // After the name: the user's relation to the team. ★ in it, ⊖ (circled
  // minus, "no entry") can't see into it; never both, as membership is
  // what we can't see.
  const relation = userOwns ? (approved ? ' ☆' : ' ★') : unknown ? ' ⊖' : '';

  label.classList.add('ghco-label');
  label.classList.toggle('ghco-label--user', userOwns);
  label.classList.toggle('ghco-label--approved', approved);
  label.classList.toggle('ghco-label--unknown', unknown);
  label.classList.toggle('ghco-label--muted', cantApprove && !approved);
  if (unknown) {
    label.title =
      "You can't see this team's members, so its approval can't be checked";
  } else if (cantApprove && !approved) {
    label.title = 'You need write access to approve these files';
  }

  label.textContent = `${checkmark}${owner}${relation}`;
  label.dataset.owner = owner;

  // Store the callback on the element to be used by the delegated listener
  label._onOwnerClick = onOwnerClick;

  container.appendChild(label);

  const drawer = createDrawer({approved, members});
  if (drawer) {
    const anchorName = `--ghco-anchor-${Math.random()
      .toString(36)
      .substring(2, 11)}`;
    drawer.style.positionAnchor = anchorName;
    container.appendChild(drawer);

    label.style.anchorName = anchorName;
  }

  return container;
};

// members: from describeMembers()
const createDrawer = ({approved, members}) => {
  const drawerContent = members
    .map((member) => {
      const memberCheckmark = member.approved ? '  ✓\t' : '\t';
      const star = member.isYou ? ' ★' : '';
      return `${approved ? memberCheckmark : ''}${member.login}${star}`;
    })
    .join('\n');

  if (!drawerContent) {
    return null;
  }

  const drawer = document.createElement('div');
  drawer.textContent = drawerContent;
  drawer.classList.add('ghco-drawer');
  drawer.popover = 'manual';
  drawer.setAttribute('role', 'drawer');
  drawer.setAttribute('aria-label', drawerContent);

  return drawer;
};

let programmaticExpansion = false;

export const setProgrammaticExpansion = (value) => {
  programmaticExpansion = value;
  if (!value) {
    updateOpenDrawers();
  }
};

export const clearHighlightedOwner = () => {
  if (programmaticExpansion) return;

  highlightedOwner = null;
  document.body.classList.remove('ghco-highlight-active');
  const labels = document.querySelectorAll('.ghco-label');
  labels.forEach((label) => {
    label.classList.remove('ghco-label--highlighted');
  });
};

const updateDrawerRadius = (drawer, label) => {
  const labelWidth = label.offsetWidth;
  const drawerWidth = drawer.offsetWidth;

  if (drawerWidth > labelWidth) {
    drawer.style.borderTopRightRadius = `${Math.min(
      drawerWidth - labelWidth,
      9 // matches .ghco-label border-radius in CSS
    )}px`;
  } else {
    drawer.style.borderTopRightRadius = '0';
  }
};

const updateOpenDrawers = () => {
  const openDrawers = document.querySelectorAll('.ghco-drawer:popover-open');
  openDrawers.forEach((drawer) => {
    const label = drawer.parentNode.querySelector('.ghco-label');
    if (!label) return;

    requestAnimationFrame(() => {
      updateDrawerRadius(drawer, label);
    });
  });
};

// Delegate listeners to avoid attaching listeners to every label
document.addEventListener('click', (ev) => {
  const label = ev.target?.closest('.ghco-label');
  if (label) {
    const owner = label.dataset.owner;
    const onOwnerClick = label._onOwnerClick;

    // Give feedback for the click
    label.classList.add('ghco-label--clicked');

    // Remove the class after the animation is complete
    setTimeout(() => {
      label.classList.remove('ghco-label--clicked');
    }, 150); // Corresponds to animation duration in CSS

    // Defer the logic slightly to allow the animation to start smoothly
    setTimeout(() => {
      // Toggle highlighting
      highlightedOwner = owner === highlightedOwner ? null : owner;
      document.body.classList.toggle(
        'ghco-highlight-active',
        !!highlightedOwner
      );

      const labels = document.querySelectorAll('.ghco-label');
      labels.forEach((accLabel) => {
        const isMatch = accLabel.dataset.owner === highlightedOwner;
        accLabel.classList.toggle('ghco-label--highlighted', isMatch);
      });

      onOwnerClick?.(highlightedOwner, ev);
    });
  }
});

document.addEventListener('mouseover', (ev) => {
  const label = ev.target?.closest('.ghco-label');
  if (!label || label.contains(ev.relatedTarget)) return;

  const drawer = label.parentNode.querySelector('.ghco-drawer');
  if (!drawer) return;

  clearTimeout(label._hideTimeout);
  drawer.showPopover();

  // Start the opening animation
  requestAnimationFrame(() => {
    const labelWidth = label.offsetWidth;
    const drawerWidth = drawer.offsetWidth;
    if (drawerWidth < labelWidth) {
      // Firefox fallback: ensure drawer is at least as wide as label
      drawer.style.width = `${labelWidth}px`;
    }

    updateDrawerRadius(drawer, label);

    drawer.style.transform = 'scaleY(1)';
    drawer.style.opacity = '1';
  });
});

document.addEventListener('mouseout', (ev) => {
  const label = ev.target?.closest('.ghco-label');
  if (!label || label.contains(ev.relatedTarget)) return;

  const drawer = label.parentNode.querySelector('.ghco-drawer');
  if (!drawer) return;

  // Start the closing animation immediately
  drawer.style.transform = 'scaleY(0)';
  drawer.style.opacity = '0';

  // Hide the popover after the animation completes
  label._hideTimeout = setTimeout(() => {
    drawer.hidePopover();
  }, 200); // Match the CSS transition duration
});
